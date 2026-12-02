import { PDFDocument, type PDFImage } from 'pdf-lib'
import type { BookManifest, PageRef } from '@shared/types'
import { toEmbeddable, type EmbeddableImage } from './images'

export interface BuildOptions {
  /** Loads the bytes for a page image candidate (URL or file path). */
  loadImage(candidate: string, signal?: AbortSignal): Promise<Uint8Array>
  /** Called after each page has been fetched (successfully or not). */
  onProgress?(done: number, total: number): void
  /** Parallel downloads. */
  concurrency?: number
  signal?: AbortSignal
}

export interface BuildResult {
  pdf: Uint8Array
  pageCount: number
  /** Page numbers that could not be downloaded and were left out. */
  failedPages: number[]
}

export class BuildError extends Error {}

export async function buildPdf(book: BookManifest, options: BuildOptions): Promise<BuildResult> {
  const { signal } = options
  const total = book.pages.length
  const images: (EmbeddableImage | null)[] = new Array(total).fill(null)
  let done = 0

  await runPool(book.pages, options.concurrency ?? 4, signal, async (page, index) => {
    images[index] = await fetchPage(page, options)
    done++
    options.onProgress?.(done, total)
  })

  const failedPages = book.pages.filter((_, i) => images[i] === null).map((p) => p.number)
  if (failedPages.length === total) {
    throw new BuildError('None of the pages could be downloaded.')
  }

  const doc = await PDFDocument.create()
  doc.setTitle(book.title)
  doc.setCreator('FlipToPDF')
  doc.setProducer('FlipToPDF (pdf-lib)')

  for (const image of images) {
    signal?.throwIfAborted()
    if (!image) continue
    const embedded: PDFImage =
      image.format === 'jpg' ? await doc.embedJpg(image.data) : await doc.embedPng(image.data)
    // One image pixel per PDF point keeps the page's aspect ratio and full resolution.
    const page = doc.addPage([embedded.width, embedded.height])
    page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height })
  }

  const pdf = await doc.save()
  return { pdf, pageCount: total - failedPages.length, failedPages }
}

async function fetchPage(page: PageRef, options: BuildOptions): Promise<EmbeddableImage | null> {
  for (const candidate of page.candidates) {
    options.signal?.throwIfAborted()
    try {
      return await toEmbeddable(await options.loadImage(candidate, options.signal))
    } catch (err) {
      if (options.signal?.aborted) throw err
      // Try the next candidate.
    }
  }
  return null
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  signal: AbortSignal | undefined,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  let next = 0
  const runners = Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, async () => {
    while (next < items.length) {
      signal?.throwIfAborted()
      const index = next++
      await worker(items[index], index)
    }
  })
  await Promise.all(runners)
}
