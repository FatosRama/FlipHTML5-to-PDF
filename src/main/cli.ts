import { resolve } from 'node:path'
import { convertBook, inspectBook, safeFileName } from './converter'
import { SandboxHelpers } from './fliphtml5/sandbox'

export interface CliArgs {
  input: string
  output: string | null
}

const USAGE = 'Usage: FlipToPDF [--out file.pdf] --convert <link-or-folder>'

/**
 * Parses `[--out <file.pdf>] --convert <link-or-folder>` (also `--flag=value`).
 * Returns null when not in CLI mode.
 *
 * Note: Electron rejects command lines with switches after a URL, so `--out`
 * must come before a link.
 */
export function parseCliArgs(argv: string[]): CliArgs | null {
  const read = (flag: string): string | null | undefined => {
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === flag) {
        const next = argv[i + 1]
        return next && !next.startsWith('--') ? next : null
      }
      if (argv[i].startsWith(`${flag}=`)) return argv[i].slice(flag.length + 1) || null
    }
    return undefined
  }

  const input = read('--convert')
  if (input === undefined) return null
  if (input === null) throw new Error(USAGE)
  const output = read('--out')
  if (output === null) throw new Error(USAGE)
  return { input, output: output ?? null }
}

/** Converts a book without showing any window. Resolves to the process exit code. */
export async function runCli(args: CliArgs): Promise<number> {
  const sandbox = new SandboxHelpers()
  try {
    const book = await inspectBook(args.input, sandbox, (m) => console.log(m))
    const output = resolve(args.output ?? `${safeFileName(book.title)}.pdf`)
    console.log(`"${book.title}": ${book.pages.length} pages -> ${output}`)

    let lastPct = -1
    const result = await convertBook(book, output, (done, total) => {
      const pct = Math.floor((done / total) * 100)
      if (pct !== lastPct && (pct % 10 === 0 || done === total)) {
        lastPct = pct
        console.log(`  ${done}/${total} pages (${pct}%)`)
      }
    })
    if (result.failedPages.length) console.warn(`Skipped pages: ${result.failedPages.join(', ')}`)
    console.log(`Saved ${output}`)
    return 0
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`)
    return 1
  } finally {
    sandbox.dispose()
  }
}
