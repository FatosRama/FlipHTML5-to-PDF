import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { IPC, type BookSummary, type ConvertSummary, type Result } from '@shared/ipc'
import type { BookManifest } from '@shared/types'
import { convertBook, inspectBook, safeFileName } from './converter'
import { SandboxHelpers } from './fliphtml5/sandbox'

const books = new Map<string, BookManifest>()
const sandbox = new SandboxHelpers()
let activeJob: AbortController | null = null
let lastOutput: string | null = null

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  const send = (channel: string, payload: unknown): void => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
  }
  const log = (message: string): void => send(IPC.log, message)

  ipcMain.handle(IPC.inspect, async (_e, input: unknown): Promise<Result<BookSummary>> => {
    if (typeof input !== 'string' || !input.trim()) return fail('Enter a FlipHTML5 link or choose a folder.')
    try {
      log(`Loading ${input.trim()}`)
      const book = await inspectBook(input, sandbox, log)
      const id = randomUUID()
      books.clear() // only the most recently loaded book is kept
      books.set(id, book)
      log(`Found "${book.title}" with ${book.pages.length} pages`)
      return {
        ok: true,
        value: {
          id,
          title: book.title,
          pageCount: book.pages.length,
          location: book.source.kind === 'remote' ? book.source.baseUrl : book.source.rootDir,
          kind: book.source.kind
        }
      }
    } catch (err) {
      log(`Error: ${message(err)}`)
      return fail(message(err))
    }
  })

  ipcMain.handle(IPC.pickFolder, async (): Promise<string | null> => {
    const win = getWindow()
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a downloaded FlipHTML5 book folder',
      properties: ['openDirectory']
    }
    const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return res.canceled ? null : (res.filePaths[0] ?? null)
  })

  ipcMain.handle(IPC.convert, async (_e, bookId: unknown): Promise<Result<ConvertSummary>> => {
    const book = typeof bookId === 'string' ? books.get(bookId) : undefined
    if (!book) return fail('Load a book first.')
    if (activeJob) return fail('A conversion is already running.')

    const win = getWindow()
    const options: Electron.SaveDialogOptions = {
      title: 'Save PDF',
      defaultPath: join(app.getPath('documents'), `${safeFileName(book.title)}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    }
    const target = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
    if (target.canceled || !target.filePath) return { ok: false, error: 'Canceled', canceled: true }

    const outputPath = /\.pdf$/i.test(target.filePath) ? target.filePath : `${target.filePath}.pdf`
    activeJob = new AbortController()
    const job = activeJob
    try {
      log(`Downloading ${book.pages.length} pages`)
      const result = await convertBook(
        book,
        outputPath,
        (done, total) => {
          send(IPC.progress, { done, total })
          win?.setProgressBar(done / total)
        },
        job.signal
      )
      lastOutput = outputPath
      if (result.failedPages.length) log(`Skipped pages that failed to download: ${result.failedPages.join(', ')}`)
      log(`Saved ${outputPath}`)
      return { ok: true, value: { outputPath, pageCount: result.pageCount, failedPages: result.failedPages } }
    } catch (err) {
      if (job.signal.aborted) {
        log('Conversion canceled')
        return { ok: false, error: 'Conversion canceled', canceled: true }
      }
      log(`Error: ${message(err)}`)
      return fail(message(err))
    } finally {
      activeJob = null
      win?.setProgressBar(-1)
    }
  })

  ipcMain.handle(IPC.cancel, () => activeJob?.abort())

  // Only the PDF this app just wrote can be opened, never an arbitrary path.
  ipcMain.handle(IPC.openResult, async () => {
    if (lastOutput) await shell.openPath(lastOutput)
  })
  ipcMain.handle(IPC.showResult, () => {
    if (lastOutput) shell.showItemInFolder(lastOutput)
  })

  app.on('before-quit', () => {
    activeJob?.abort()
    sandbox.dispose()
  })
}

function fail(error: string): Result<never> {
  return { ok: false, error }
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
