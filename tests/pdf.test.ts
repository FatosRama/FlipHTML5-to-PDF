import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { buildPdf, BuildError } from '../src/main/pdf/builder'
import { detectFormat, toEmbeddable } from '../src/main/pdf/images'
import type { BookManifest } from '../src/shared/types'

const solid = (format: 'jpeg' | 'png' | 'webp', width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#3366cc' } })
    .toFormat(format)
    .toBuffer()
    .then((b) => new Uint8Array(b))

describe('images', () => {
  it('detects formats from magic bytes', async () => {
    expect(detectFormat(await solid('jpeg', 4, 4))).toBe('jpg')
    expect(detectFormat(await solid('png', 4, 4))).toBe('png')
    expect(detectFormat(await solid('webp', 4, 4))).toBe('webp')
    expect(detectFormat(new TextEncoder().encode('<html>'))).toBe('unknown')
  })

  it('converts webp to jpeg and passes jpeg through', async () => {
    const jpeg = await solid('jpeg', 4, 4)
    expect((await toEmbeddable(jpeg)).data).toBe(jpeg)
    const converted = await toEmbeddable(await solid('webp', 4, 4))
    expect(converted.format).toBe('jpg')
    expect(detectFormat(converted.data)).toBe('jpg')
  })

  it('rejects non-images', async () => {
    await expect(toEmbeddable(new TextEncoder().encode('Not Found'))).rejects.toThrow()
  })
})

describe('buildPdf', () => {
  const book: BookManifest = {
    title: 'Test Book',
    source: { kind: 'remote', baseUrl: 'https://online.fliphtml5.com/a/b/' },
    pages: [
      { number: 1, candidates: ['p1.webp'] },
      { number: 2, candidates: ['missing.jpg', 'p2.png'] },
      { number: 3, candidates: ['p3.jpg'] },
      { number: 4, candidates: ['gone.jpg'] }
    ]
  }

  it('builds pages in order, using fallbacks and skipping missing pages', async () => {
    const files: Record<string, Uint8Array> = {
      'p1.webp': await solid('webp', 100, 140),
      'p2.png': await solid('png', 120, 160),
      'p3.jpg': await solid('jpeg', 140, 180)
    }
    const progress: number[] = []
    const result = await buildPdf(book, {
      loadImage: async (c) => {
        await new Promise((r) => setTimeout(r, Math.random() * 10))
        if (!files[c]) throw new Error('404')
        return files[c]
      },
      onProgress: (done) => progress.push(done)
    })

    expect(result.failedPages).toEqual([4])
    expect(result.pageCount).toBe(3)
    expect(progress).toEqual([1, 2, 3, 4])

    const doc = await PDFDocument.load(result.pdf)
    expect(doc.getTitle()).toBe('Test Book')
    expect(doc.getPages().map((p) => [p.getWidth(), p.getHeight()])).toEqual([
      [100, 140],
      [120, 160],
      [140, 180]
    ])
  })

  it('fails when no page can be loaded', async () => {
    await expect(
      buildPdf(book, {
        loadImage: async () => {
          throw new Error('offline')
        }
      })
    ).rejects.toBeInstanceOf(BuildError)
  })

  it('stops when cancelled', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(
      buildPdf(book, { loadImage: async () => new Uint8Array(), signal: controller.signal })
    ).rejects.toThrow()
  })
})
