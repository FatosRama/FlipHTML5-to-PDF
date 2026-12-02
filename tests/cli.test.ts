import { describe, expect, it } from 'vitest'
import { parseCliArgs } from '../src/main/cli'

describe('parseCliArgs', () => {
  const exe = ['FlipToPDF.exe']

  it('returns null outside CLI mode', () => {
    expect(parseCliArgs([...exe, '.'])).toBeNull()
  })

  it('reads separate and = forms', () => {
    expect(parseCliArgs([...exe, '--out', 'a.pdf', '--convert', 'https://x'])).toEqual({
      input: 'https://x',
      output: 'a.pdf'
    })
    expect(parseCliArgs([...exe, '--out=b.pdf', '--convert=C:\\book'])).toEqual({
      input: 'C:\\book',
      output: 'b.pdf'
    })
    expect(parseCliArgs([...exe, '--convert', 'C:\\book'])).toEqual({ input: 'C:\\book', output: null })
  })

  it('rejects missing values', () => {
    expect(() => parseCliArgs([...exe, '--convert'])).toThrow(/Usage/)
    expect(() => parseCliArgs([...exe, '--convert', 'x', '--out'])).toThrow(/Usage/)
  })
})
