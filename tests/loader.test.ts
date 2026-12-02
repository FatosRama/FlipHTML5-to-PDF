import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { BookLoadError, imageCandidates, loadBook, type LoaderDeps } from '../src/main/fliphtml5/loader'
import type { BookSource } from '../src/shared/types'

const REMOTE: BookSource = { kind: 'remote', baseUrl: 'https://online.fliphtml5.com/ab/cd/' }
const CONFIG_URL = 'https://online.fliphtml5.com/ab/cd/javascript/config.js'

function deps(files: Record<string, string>, existing: string[] = []): LoaderDeps {
  return {
    fetchText: vi.fn(async (url: string) => files[url] ?? null),
    urlExists: vi.fn(async (url: string) => existing.includes(url))
  }
}

describe('imageCandidates', () => {
  it('resolves bare names against files/large', () => {
    expect(imageCandidates(REMOTE, 'p1.webp')[0]).toBe('https://online.fliphtml5.com/ab/cd/files/large/p1.webp')
  })

  it('keeps explicit files/ paths and strips ../', () => {
    expect(imageCandidates(REMOTE, '../files/large/p1.jpg?v=2')).toEqual([
      'https://online.fliphtml5.com/ab/cd/files/large/p1.jpg?v=2'
    ])
  })

  it('passes through absolute and protocol-relative URLs', () => {
    expect(imageCandidates(REMOTE, 'https://cdn.x/p.jpg')).toEqual(['https://cdn.x/p.jpg'])
    expect(imageCandidates(REMOTE, '//cdn.x/p.jpg')).toEqual(['https://cdn.x/p.jpg'])
  })

  it('keeps local paths inside the book folder', () => {
    const local: BookSource = { kind: 'local', rootDir: join(tmpdir(), 'book') }
    expect(imageCandidates(local, 'p1.jpg')[0]).toBe(join(tmpdir(), 'book', 'files', 'large', 'p1.jpg'))
    expect(imageCandidates(local, 'files/../../../evil.jpg')).toEqual([])
    expect(imageCandidates(local, 'https://cdn.x/p.jpg')).toEqual([])
  })
})

describe('loadBook (remote)', () => {
  it('uses the plain page list from config.js', async () => {
    const config = `var htmlConfig = ${JSON.stringify({
      meta: { title: 'Brochure' },
      fliphtml5_pages: [{ n: ['one.webp'] }, { n: ['two.webp'] }]
    })};`
    const book = await loadBook(REMOTE, deps({ [CONFIG_URL]: config }))
    expect(book.title).toBe('Brochure')
    expect(book.pages.map((p) => p.number)).toEqual([1, 2])
    expect(book.pages[1].candidates[0]).toBe('https://online.fliphtml5.com/ab/cd/files/large/two.webp')
  })

  it('decrypts encrypted page lists through the helpers', async () => {
    const config = `var htmlConfig = ${JSON.stringify({ fliphtml5_pages: 'ENCRYPTED' })};`
    const d = deps({ [CONFIG_URL]: config })
    d.helpers = {
      evaluateConfig: vi.fn(),
      decryptPages: vi.fn(async () => '[{"n":["x.jpg"]},{"n":["y.jpg"]}]\u0000')
    }
    const book = await loadBook(REMOTE, d)
    expect(d.helpers.decryptPages).toHaveBeenCalledWith('ENCRYPTED')
    expect(book.pages).toHaveLength(2)
    expect(book.title).toBe('fliphtml5-ab-cd')
  })

  it('evaluates non-JSON configs in the sandbox', async () => {
    const d = deps({ [CONFIG_URL]: "var htmlConfig = {fliphtml5_pages: [{n: ['z.jpg']}]}" })
    d.helpers = {
      evaluateConfig: vi.fn(async () => ({ fliphtml5_pages: [{ n: ['z.jpg'] }] })),
      decryptPages: vi.fn()
    }
    const book = await loadBook(REMOTE, d)
    expect(d.helpers.evaluateConfig).toHaveBeenCalled()
    expect(book.pages[0].candidates[0]).toContain('/files/large/z.jpg')
  })

  it('falls back to probing numbered images', async () => {
    const base = 'https://online.fliphtml5.com/ab/cd/files/large/'
    const d = deps({}, [`${base}1.jpg`, `${base}2.jpg`, `${base}3.jpg`])
    const book = await loadBook(REMOTE, d)
    expect(book.pages.map((p) => p.candidates[0])).toEqual([`${base}1.jpg`, `${base}2.jpg`, `${base}3.jpg`])
  })

  it('throws when nothing can be found', async () => {
    await expect(loadBook(REMOTE, deps({}))).rejects.toBeInstanceOf(BookLoadError)
  })
})

describe('loadBook (local)', () => {
  it('scans files/large in natural order when config.js is missing', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fliptopdf-local-'))
    const large = join(root, 'files', 'large')
    mkdirSync(large, { recursive: true })
    for (const name of ['10.jpg', '2.jpg', '1.jpg', 'notes.txt']) writeFileSync(join(large, name), 'x')

    const book = await loadBook({ kind: 'local', rootDir: root }, deps({}))
    expect(book.pages.map((p) => p.candidates[0])).toEqual([
      join(large, '1.jpg'),
      join(large, '2.jpg'),
      join(large, '10.jpg')
    ])
  })
})
