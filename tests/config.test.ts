import { describe, expect, it } from 'vitest'
import {
  decodeHtmlEntities,
  extractConfigObject,
  parseConfig,
  parseDecryptedPages,
  primaryImage
} from '../src/main/fliphtml5/config'

const PLAIN_CONFIG = `var htmlConfig = {"meta":{"title":"My &amp; Book"},"bookConfig":{"totalPageCount":"3"},
"fliphtml5_pages":[{"n":["a1.webp"],"t":"../files/thumb/a1.webp"},{"n":["a2.webp"],"t":""},{"n":[],"t":""}]};`

describe('extractConfigObject', () => {
  it('parses the object out of the script', () => {
    const config = extractConfigObject(PLAIN_CONFIG)
    expect(config).not.toBeNull()
    expect(Array.isArray(config!['fliphtml5_pages'])).toBe(true)
  })

  it('returns null for non-JSON scripts', () => {
    expect(extractConfigObject("var htmlConfig = {a: 'b'}")).toBeNull()
    expect(extractConfigObject('nothing here')).toBeNull()
  })
})

describe('parseConfig', () => {
  it('reads title, pages and page count from a plain config', () => {
    const parsed = parseConfig(extractConfigObject(PLAIN_CONFIG)!)
    expect(parsed.title).toBe('My & Book')
    expect(parsed.pages).toHaveLength(3)
    expect(parsed.encryptedPages).toBeNull()
    expect(parsed.totalPageCount).toBe(3)
  })

  it('detects encrypted page lists', () => {
    const parsed = parseConfig({ fliphtml5_pages: 'aGVsbG8gd29ybGQ=', meta: { title: 'X' } })
    expect(parsed.pages).toBeNull()
    expect(parsed.encryptedPages).toBe('aGVsbG8gd29ybGQ=')
  })

  it('accepts page lists stored as JSON strings', () => {
    const parsed = parseConfig({ fliphtml5_pages: '[{"n":["1.jpg"]}]' })
    expect(parsed.pages).toEqual([{ n: ['1.jpg'] }])
    expect(parsed.encryptedPages).toBeNull()
  })
})

describe('parseDecryptedPages', () => {
  it('trims garbage after the closing bracket', () => {
    expect(parseDecryptedPages('[{"n":["p1.jpg"]}]\u0000\u0003junk')).toEqual([{ n: ['p1.jpg'] }])
  })

  it('accepts already parsed arrays', () => {
    expect(parseDecryptedPages([{ n: ['x'] }, 5])).toEqual([{ n: ['x'] }])
  })

  it('throws on invalid output', () => {
    expect(() => parseDecryptedPages('nonsense')).toThrow()
  })
})

describe('primaryImage', () => {
  it('returns the first non-empty image', () => {
    expect(primaryImage({ n: ['', 'b.jpg', 'c.jpg'] })).toBe('b.jpg')
    expect(primaryImage({ n: 'single.jpg' })).toBe('single.jpg')
    expect(primaryImage({ n: [] })).toBeNull()
    expect(primaryImage({})).toBeNull()
  })
})

describe('decodeHtmlEntities', () => {
  it('decodes named and numeric entities', () => {
    expect(decodeHtmlEntities('A &amp; B &#39;C&#39; &#x263A; &unknown;')).toBe("A & B 'C' ☺ &unknown;")
  })
})
