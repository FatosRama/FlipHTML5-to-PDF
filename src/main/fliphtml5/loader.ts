import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { basename, join, relative, resolve, isAbsolute } from 'node:path'
import type { BookManifest, BookSource, PageRef } from '@shared/types'
import {
  extractConfigObject,
  parseConfig,
  parseDecryptedPages,
  primaryImage,
  type RawPage
} from './config'

/** Helpers that need a JavaScript sandbox (provided by Electron at runtime). */
export interface ConfigHelpers {
  /** Runs config.js in isolation and returns its `htmlConfig` object. */
  evaluateConfig(script: string): Promise<unknown>
  /** Decodes an encrypted `fliphtml5_pages` string with FlipHTML5's deString module. */
  decryptPages(encrypted: string): Promise<unknown>
}

export interface LoaderDeps {
  /** GETs a URL as text. Resolves to null on 404. */
  fetchText(url: string): Promise<string | null>
  /** Checks whether a URL exists. */
  urlExists(url: string): Promise<boolean>
  helpers?: ConfigHelpers
  log?(message: string): void
}

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.webp', '.png']
const MAX_PROBED_PAGES = 2000

export class BookLoadError extends Error {}

export async function loadBook(source: BookSource, deps: LoaderDeps): Promise<BookManifest> {
  const log = deps.log ?? (() => {})
  const script = await readConfigScript(source, deps)

  let title: string | null = null
  let rawPages: RawPage[] | null = null
  let advertisedCount: number | null = null

  if (script) {
    let configObject: unknown = extractConfigObject(script)
    if (!configObject && deps.helpers) {
      log('config.js is not plain JSON, evaluating it in a sandbox')
      configObject = await deps.helpers.evaluateConfig(script).catch((err: unknown) => {
        log(`Sandbox evaluation failed: ${errorMessage(err)}`)
        return null
      })
    }

    if (configObject && typeof configObject === 'object' && !Array.isArray(configObject)) {
      const parsed = parseConfig(configObject as Record<string, unknown>)
      title = parsed.title
      advertisedCount = parsed.totalPageCount
      rawPages = parsed.pages

      if (!rawPages && parsed.encryptedPages) {
        if (deps.helpers) {
          log('Page list is encrypted, decoding it')
          try {
            rawPages = parseDecryptedPages(await deps.helpers.decryptPages(parsed.encryptedPages))
          } catch (err) {
            log(`Could not decode the page list: ${errorMessage(err)}`)
          }
        } else {
          log('Page list is encrypted and no decoder is available')
        }
      }
    }
  } else {
    log('config.js not found, falling back to scanning page images')
  }

  let pages: PageRef[] = []
  if (rawPages && rawPages.length > 0) {
    pages = rawPages.flatMap((page, index) => {
      const image = primaryImage(page)
      if (!image) return []
      const candidates = imageCandidates(source, image)
      return candidates.length ? [{ number: index + 1, candidates }] : []
    })
  }

  if (pages.length === 0) {
    pages = await discoverPages(source, deps, advertisedCount)
  }

  if (pages.length === 0) {
    throw new BookLoadError(
      'No pages were found for this book. It may be private, removed, or use a format this app does not support yet.'
    )
  }

  return { title: title ?? defaultTitle(source), source, pages }
}

/** Builds the list of locations to try for an image referenced by the config. */
export function imageCandidates(source: BookSource, name: string): string[] {
  const trimmed = name.trim().replace(/\\/g, '/')
  if (!trimmed) return []

  if (source.kind === 'remote') {
    if (/^https?:\/\//i.test(trimmed)) return [trimmed]
    if (trimmed.startsWith('//')) return [`https:${trimmed}`]
  } else if (/^(https?:)?\/\//i.test(trimmed)) {
    return [] // Remote references can't be resolved inside an offline book.
  }

  const clean = trimmed.replace(/^(\.{1,2}\/)+/, '').replace(/^\/+/, '')
  const relativePaths = clean.toLowerCase().startsWith('files/')
    ? [clean]
    : [`files/large/${clean}`, `files/page/${clean}`]

  if (source.kind === 'remote') {
    return relativePaths.map((p) => new URL(p, source.baseUrl).href)
  }

  return relativePaths
    .map((p) => p.replace(/[?#].*$/, ''))
    .map((p) => resolve(source.rootDir, ...p.split('/')))
    .filter((p) => isInside(source.rootDir, p))
}

async function readConfigScript(source: BookSource, deps: LoaderDeps): Promise<string | null> {
  if (source.kind === 'remote') {
    return deps.fetchText(new URL('javascript/config.js', source.baseUrl).href)
  }
  const file = join(source.rootDir, 'javascript', 'config.js')
  return existsSync(file) ? readFile(file, 'utf8') : null
}

/** Finds pages without a usable config by looking for numbered images. */
async function discoverPages(
  source: BookSource,
  deps: LoaderDeps,
  advertisedCount: number | null
): Promise<PageRef[]> {
  if (source.kind === 'local') return discoverLocalPages(source.rootDir)

  // Older books name their pages files/large/1.jpg, 2.jpg, ...
  const largeDir = new URL('files/large/', source.baseUrl)
  let extension: string | null = null
  for (const ext of IMAGE_EXTENSIONS) {
    if (await deps.urlExists(new URL(`1${ext}`, largeDir).href)) {
      extension = ext
      break
    }
  }
  if (!extension) return []

  const limit = Math.min(advertisedCount ?? MAX_PROBED_PAGES, MAX_PROBED_PAGES)
  const pages: PageRef[] = [{ number: 1, candidates: [new URL(`1${extension}`, largeDir).href] }]
  for (let n = 2; n <= limit; n++) {
    const url = new URL(`${n}${extension}`, largeDir).href
    if (!advertisedCount && !(await deps.urlExists(url))) break
    pages.push({ number: n, candidates: [url] })
  }
  return pages
}

async function discoverLocalPages(rootDir: string): Promise<PageRef[]> {
  for (const folder of ['large', 'page', 'mobile']) {
    const dir = join(rootDir, 'files', folder)
    if (!existsSync(dir)) continue
    const images = (await readdir(dir)).filter((f) =>
      IMAGE_EXTENSIONS.some((ext) => f.toLowerCase().endsWith(ext))
    )
    if (images.length === 0) continue
    images.sort(naturalCompare)
    return images.map((file, i) => ({ number: i + 1, candidates: [join(dir, file)] }))
  }
  return []
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
}

function defaultTitle(source: BookSource): string {
  if (source.kind === 'local') return basename(source.rootDir)
  const parts = new URL(source.baseUrl).pathname.split('/').filter(Boolean)
  return `fliphtml5-${parts.join('-')}`
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
