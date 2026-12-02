import { existsSync, statSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import type { BookSource } from '@shared/types'

const ONLINE_HOST = 'online.fliphtml5.com'
const KNOWN_HOSTS = new Set([ONLINE_HOST, 'fliphtml5.com', 'www.fliphtml5.com'])

/**
 * Turns a FlipHTML5 link into the canonical book root URL.
 *
 * Accepts links such as:
 *   https://online.fliphtml5.com/abcde/fghi/
 *   https://online.fliphtml5.com/abcde/fghi/#p=3
 *   https://fliphtml5.com/abcde/fghi/Some-Title/
 *   online.fliphtml5.com/abcde/fghi
 */
export function parseBookUrl(input: string): string | null {
  let text = input.trim()
  if (!text) return null
  if (!/^[a-z]+:\/\//i.test(text)) {
    // Bare host without a scheme, e.g. "online.fliphtml5.com/abc/def"
    if (!/^(www\.|online\.)?fliphtml5\.com\//i.test(text)) return null
    text = `https://${text}`
  }

  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (!/^https?:$/.test(url.protocol)) return null
  if (!KNOWN_HOSTS.has(url.hostname.toLowerCase())) return null

  const segments = url.pathname.split('/').filter(Boolean)
  if (segments.length < 2) return null
  const [user, book] = segments
  if (!/^\w+$/.test(user) || !/^\w+$/.test(book)) return null

  return `https://${ONLINE_HOST}/${user}/${book}/`
}

/**
 * Finds the root folder of an offline (downloaded / exported) FlipHTML5 book.
 * The user may pick the folder itself, its index.html, or javascript/config.js.
 */
export function findLocalBookRoot(inputPath: string): string | null {
  const trimmed = inputPath.trim()
  if (!trimmed) return null
  let candidate = resolve(trimmed)
  if (!existsSync(candidate)) return null

  if (statSync(candidate).isFile()) {
    candidate = dirname(candidate)
    if (basename(candidate).toLowerCase() === 'javascript') candidate = dirname(candidate)
  }

  // Walk up a couple of levels in case a nested folder (e.g. files/large) was chosen.
  for (let i = 0; i < 3; i++) {
    if (existsSync(resolve(candidate, 'javascript', 'config.js'))) return candidate
    if (existsSync(resolve(candidate, 'files', 'large'))) return candidate
    const parent = dirname(candidate)
    if (parent === candidate) break
    candidate = parent
  }
  return null
}

export class SourceError extends Error {}

/** Resolves user input (link or path) into a book source. */
export function resolveSource(input: string): BookSource {
  const url = parseBookUrl(input)
  if (url) return { kind: 'remote', baseUrl: url }

  if (/^[a-z]+:\/\//i.test(input.trim())) {
    throw new SourceError(
      'That link does not look like a FlipHTML5 book. Expected something like https://online.fliphtml5.com/abcde/fghi/'
    )
  }

  const root = findLocalBookRoot(input)
  if (root) return { kind: 'local', rootDir: root }

  throw new SourceError(
    'Could not find a FlipHTML5 book there. Pick the book folder that contains "javascript/config.js" or "files/large".'
  )
}
