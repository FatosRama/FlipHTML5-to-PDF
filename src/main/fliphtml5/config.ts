/**
 * Parsing of FlipHTML5's `javascript/config.js`.
 *
 * The file is a script of the form `var htmlConfig = { ... };` whose object is
 * (almost always) valid JSON. The interesting part is `fliphtml5_pages`, which is
 * either an array of `{ n: string[], t: string }` or, in newer books, an encrypted
 * string that must be decoded by FlipHTML5's own deString module.
 */

export interface RawPage {
  n?: unknown
  t?: unknown
}

export interface ParsedConfig {
  title: string | null
  /** Plain page list, when the config is not encrypted */
  pages: RawPage[] | null
  /** Encrypted `fliphtml5_pages` payload, when present */
  encryptedPages: string | null
  /** Page count advertised by the config, if any */
  totalPageCount: number | null
}

/** Extracts the object literal from config.js and parses it as JSON. */
export function extractConfigObject(script: string): Record<string, unknown> | null {
  const start = script.indexOf('{')
  const end = script.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const value: unknown = JSON.parse(script.slice(start, end + 1))
    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

export function parseConfig(config: Record<string, unknown>): ParsedConfig {
  const rawPages = config['fliphtml5_pages']
  const bookConfig = isRecord(config['bookConfig']) ? config['bookConfig'] : {}
  const meta = isRecord(config['meta']) ? config['meta'] : {}

  let pages: RawPage[] | null = null
  let encryptedPages: string | null = null
  if (Array.isArray(rawPages)) {
    pages = rawPages.filter(isRecord)
  } else if (typeof rawPages === 'string' && rawPages.trim()) {
    const trimmed = rawPages.trim()
    // Some configs store the plain array as a JSON string.
    const asJson = trimmed.startsWith('[') ? tryParseArray(trimmed) : null
    if (asJson) pages = asJson.filter(isRecord)
    else encryptedPages = trimmed
  }

  const title = firstString(
    meta['title'],
    bookConfig['bookTitle'],
    bookConfig['BookTitle'],
    config['title']
  )

  const total = Number(
    bookConfig['totalPageCount'] ?? bookConfig['TotalPageCount'] ?? config['totalPageCount'] ?? NaN
  )

  return {
    title: title ? decodeHtmlEntities(title).trim() || null : null,
    pages,
    encryptedPages,
    totalPageCount: Number.isFinite(total) && total > 0 ? Math.floor(total) : null
  }
}

/** Normalises the output of the deString decoder into a page list. */
export function parseDecryptedPages(decoded: unknown): RawPage[] {
  let value = decoded
  if (typeof value === 'string') {
    // The decoder can leave padding garbage after the closing bracket.
    const end = value.lastIndexOf(']')
    value = tryParseArray(end > 0 ? value.slice(0, end + 1) : value)
  }
  if (!Array.isArray(value)) throw new Error('Decrypted page list is not an array')
  return value.filter(isRecord)
}

/** Returns the main image file name for a page entry. */
export function primaryImage(page: RawPage): string | null {
  if (Array.isArray(page.n)) {
    const first = page.n.find((x): x is string => typeof x === 'string' && x.trim() !== '')
    if (first) return first.trim()
  } else if (typeof page.n === 'string' && page.n.trim()) {
    return page.n.trim()
  }
  return null
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
}

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const hex = entity[1].toLowerCase() === 'x'
      const code = hex ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10)
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match
  })
}

function tryParseArray(text: string): unknown[] | null {
  try {
    const value: unknown = JSON.parse(text)
    return Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

function firstString(...values: unknown[]): string | undefined {
  return values.find((v): v is string => typeof v === 'string' && v.trim() !== '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
