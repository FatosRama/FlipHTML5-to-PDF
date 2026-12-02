import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { convertBook, inspectBook, safeFileName } from '../src/main/converter'

describe('safeFileName', () => {
  it('removes characters Windows does not allow', () => {
    expect(safeFileName('Q1: Report / "Final"?')).toBe('Q1 Report Final')
    expect(safeFileName('  ...  ')).toBe('book')
    expect(safeFileName('CON')).toBe('book')
  })
})

describe('offline book end-to-end', () => {
  it('converts a local FlipHTML5 folder into a PDF', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fliptopdf-e2e-'))
    mkdirSync(join(root, 'javascript'))
    mkdirSync(join(root, 'files', 'large'), { recursive: true })
    const names = ['cover.webp', 'inside.webp', 'back.jpg']
    for (const [i, name] of names.entries()) {
      const img = sharp({ create: { width: 200 + i, height: 300, channels: 3, background: '#ffffff' } })
      await (name.endsWith('.webp') ? img.webp() : img.jpeg()).toFile(join(root, 'files', 'large', name))
    }
    writeFileSync(
      join(root, 'javascript', 'config.js'),
      `var htmlConfig = ${JSON.stringify({
        meta: { title: 'Offline Sample' },
        fliphtml5_pages: names.map((n) => ({ n: [n], t: '' }))
      })};`
    )

    const book = await inspectBook(root, undefined)
    expect(book.title).toBe('Offline Sample')
    expect(book.pages).toHaveLength(3)

    const out = join(root, 'out.pdf')
    const result = await convertBook(book, out, () => {})
    expect(result.failedPages).toEqual([])

    const doc = await PDFDocument.load(readFileSync(out))
    expect(doc.getPageCount()).toBe(3)
    expect(doc.getPages().map((p) => p.getWidth())).toEqual([200, 201, 202])
  })
})
