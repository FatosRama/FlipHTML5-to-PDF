/** Contract between the renderer and the main process. */

export const IPC = {
  inspect: 'book:inspect',
  pickFolder: 'dialog:pick-folder',
  convert: 'book:convert',
  cancel: 'book:cancel',
  openResult: 'result:open',
  showResult: 'result:show',
  progress: 'event:progress',
  log: 'event:log'
} as const

export type Result<T> = { ok: true; value: T } | { ok: false; error: string; canceled?: boolean }

export interface BookSummary {
  id: string
  title: string
  pageCount: number
  /** Book URL or folder path */
  location: string
  kind: 'remote' | 'local'
}

export interface ConvertSummary {
  outputPath: string
  pageCount: number
  failedPages: number[]
}

export interface ProgressEvent {
  done: number
  total: number
}

export interface FlipApi {
  inspect(input: string): Promise<Result<BookSummary>>
  pickFolder(): Promise<string | null>
  /** Asks where to save, then converts. */
  convert(bookId: string): Promise<Result<ConvertSummary>>
  cancel(): Promise<void>
  openResult(): Promise<void>
  showResult(): Promise<void>
  /** Path of a dropped file or folder. */
  pathForFile(file: File): string
  onProgress(listener: (event: ProgressEvent) => void): () => void
  onLog(listener: (message: string) => void): () => void
}
