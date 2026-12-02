import { readFile, writeFile } from 'node:fs/promises'
import type { BookManifest } from '@shared/types'
import { fetchBuffer, fetchText, urlExists } from './fliphtml5/http'
import { loadBook, type ConfigHelpers } from './fliphtml5/loader'
import { resolveSource } from './fliphtml5/source'
import { buildPdf, type BuildResult } from './pdf/builder'

/** Reads a FlipHTML5 book (link or folder) into a page manifest. */
export async function inspectBook(
  input: string,
  helpers: ConfigHelpers | undefined,
  log: (message: string) => void = () => {}
): Promise<BookManifest> {
  const source = resolveSource(input)
  return loadBook(source, {
    fetchText: (url) => fetchText(url),
    urlExists: (url) => urlExists(url),
    helpers,
    log
  })
}

/** Downloads every page of the book and writes the PDF to `outputPath`. */
export async function convertBook(
  book: BookManifest,
  outputPath: string,
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<BuildResult> {
  const result = await buildPdf(book, {
    loadImage: async (candidate, s) =>
      /^https?:\/\//i.test(candidate)
        ? new Uint8Array(await fetchBuffer(candidate, s))
        : new Uint8Array(await readFile(candidate)),
    onProgress,
    concurrency: book.source.kind === 'remote' ? 4 : 8,
    signal
  })
  signal?.throwIfAborted()
  await writeFile(outputPath, result.pdf)
  return result
}

/** Makes a book title safe to use as a file name. */
export function safeFileName(title: string): string {
  const cleaned = title
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 120)
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cleaned) || !cleaned ? 'book' : cleaned
}
