import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import type { BookSummary, ConvertSummary, ProgressEvent } from '@shared/ipc'
import './styles.css'

type Phase =
  | { name: 'idle' }
  | { name: 'loading' }
  | { name: 'ready'; book: BookSummary }
  | { name: 'converting'; book: BookSummary; progress: ProgressEvent }
  | { name: 'done'; book: BookSummary; result: ConvertSummary }

const MAX_LOG_LINES = 200

export default function App(): React.JSX.Element {
  const [input, setInput] = useState('')
  const [phase, setPhase] = useState<Phase>({ name: 'idle' })
  const [error, setError] = useState<string | null>(null)
  const [logs, setLogs] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const logRef = useRef<HTMLPreElement>(null)

  useEffect(() => {
    const offLog = window.api.onLog((line) =>
      setLogs((prev) => [...prev, `${new Date().toLocaleTimeString()}  ${line}`].slice(-MAX_LOG_LINES))
    )
    const offProgress = window.api.onProgress((progress) =>
      setPhase((p) => (p.name === 'converting' ? { ...p, progress } : p))
    )
    return () => {
      offLog()
      offProgress()
    }
  }, [])

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [logs])

  const busy = phase.name === 'loading' || phase.name === 'converting'

  async function load(value: string): Promise<void> {
    if (!value.trim() || busy) return
    setError(null)
    setPhase({ name: 'loading' })
    const res = await window.api.inspect(value)
    if (res.ok) {
      setPhase({ name: 'ready', book: res.value })
    } else {
      setError(res.error)
      setPhase({ name: 'idle' })
    }
  }

  async function convert(book: BookSummary): Promise<void> {
    setError(null)
    setPhase({ name: 'converting', book, progress: { done: 0, total: book.pageCount } })
    const res = await window.api.convert(book.id)
    if (res.ok) {
      setPhase({ name: 'done', book, result: res.value })
    } else {
      if (!res.canceled) setError(res.error)
      setPhase({ name: 'ready', book })
    }
  }

  async function browse(): Promise<void> {
    const folder = await window.api.pickFolder()
    if (folder) {
      setInput(folder)
      void load(folder)
    }
  }

  function onSubmit(event: FormEvent): void {
    event.preventDefault()
    void load(input)
  }

  function onDrop(event: DragEvent): void {
    event.preventDefault()
    setDragging(false)
    if (busy) return
    const file = event.dataTransfer.files[0]
    const text = event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain')
    const value = file ? window.api.pathForFile(file) : text.split('\n')[0]?.trim()
    if (value) {
      setInput(value)
      void load(value)
    }
  }

  function reset(): void {
    setPhase({ name: 'idle' })
    setInput('')
    setError(null)
  }

  return (
    <div
      className={`app ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <header>
        <h1>FlipToPDF</h1>
        <p className="subtitle">Turn a FlipHTML5 flipbook into a PDF.</p>
      </header>

      <form className="card" onSubmit={onSubmit}>
        <label htmlFor="source">Book link or folder</label>
        <div className="row">
          <input
            id="source"
            type="text"
            placeholder="https://online.fliphtml5.com/abcde/fghi/"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy}
            spellCheck={false}
            autoFocus
          />
          <button type="button" className="secondary" onClick={() => void browse()} disabled={busy}>
            Browse…
          </button>
          <button type="submit" disabled={busy || !input.trim()}>
            {phase.name === 'loading' ? 'Loading…' : 'Load'}
          </button>
        </div>
        <p className="hint">
          Paste a FlipHTML5 link, choose a downloaded book folder, or drop either onto this window.
        </p>
      </form>

      {error && (
        <div className="card error" role="alert">
          {error}
        </div>
      )}

      {'book' in phase && (
        <section className="card book">
          <div className="book-info">
            <h2 title={phase.book.title}>{phase.book.title}</h2>
            <p className="muted">
              {phase.book.pageCount} pages · {phase.book.kind === 'remote' ? 'Online' : 'Local folder'}
            </p>
            <p className="muted location" title={phase.book.location}>
              {phase.book.location}
            </p>
          </div>

          {phase.name === 'ready' && (
            <button onClick={() => void convert(phase.book)}>Convert to PDF</button>
          )}

          {phase.name === 'converting' && (
            <div className="progress-block">
              <progress value={phase.progress.done} max={phase.progress.total} />
              <div className="row between">
                <span className="muted">
                  {phase.progress.done} / {phase.progress.total} pages
                </span>
                <button className="secondary" onClick={() => void window.api.cancel()}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {phase.name === 'done' && (
            <div className="done">
              <p>
                Saved <strong>{phase.result.pageCount}</strong> pages to
                <br />
                <span className="location" title={phase.result.outputPath}>
                  {phase.result.outputPath}
                </span>
              </p>
              {phase.result.failedPages.length > 0 && (
                <p className="warning">
                  {phase.result.failedPages.length} page(s) could not be downloaded and were skipped:{' '}
                  {phase.result.failedPages.join(', ')}
                </p>
              )}
              <div className="row">
                <button onClick={() => void window.api.openResult()}>Open PDF</button>
                <button className="secondary" onClick={() => void window.api.showResult()}>
                  Show in folder
                </button>
                <button className="secondary" onClick={reset}>
                  Convert another
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <details className="log">
        <summary>Activity log</summary>
        <pre ref={logRef}>{logs.length ? logs.join('\n') : 'Nothing yet.'}</pre>
      </details>

      <footer className="muted">
        Only convert books you own or have permission to download.
      </footer>
    </div>
  )
}
