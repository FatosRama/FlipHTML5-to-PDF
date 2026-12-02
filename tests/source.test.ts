import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findLocalBookRoot, parseBookUrl, resolveSource, SourceError } from '../src/main/fliphtml5/source'

describe('parseBookUrl', () => {
  it.each([
    ['https://online.fliphtml5.com/abcde/fghi/', 'https://online.fliphtml5.com/abcde/fghi/'],
    ['https://online.fliphtml5.com/abcde/fghi', 'https://online.fliphtml5.com/abcde/fghi/'],
    ['https://online.fliphtml5.com/abcde/fghi/#p=4', 'https://online.fliphtml5.com/abcde/fghi/'],
    ['http://online.fliphtml5.com/abcde/fghi/index.html', 'https://online.fliphtml5.com/abcde/fghi/'],
    ['https://fliphtml5.com/abcde/fghi/My-Book/', 'https://online.fliphtml5.com/abcde/fghi/'],
    ['online.fliphtml5.com/abcde/fghi', 'https://online.fliphtml5.com/abcde/fghi/'],
    ['  https://ONLINE.fliphtml5.com/ab/cd/  ', 'https://online.fliphtml5.com/ab/cd/']
  ])('normalises %s', (input, expected) => {
    expect(parseBookUrl(input)).toBe(expected)
  })

  it.each([
    '',
    'https://example.com/abcde/fghi/',
    'https://online.fliphtml5.com/abcde/',
    'ftp://online.fliphtml5.com/a/b/',
    'C:\\books\\mine',
    'not a url'
  ])('rejects %s', (input) => {
    expect(parseBookUrl(input)).toBeNull()
  })
})

describe('findLocalBookRoot', () => {
  const root = mkdtempSync(join(tmpdir(), 'fliptopdf-src-'))
  mkdirSync(join(root, 'javascript'))
  mkdirSync(join(root, 'files', 'large'), { recursive: true })
  writeFileSync(join(root, 'javascript', 'config.js'), 'var htmlConfig = {}')
  writeFileSync(join(root, 'index.html'), '<html></html>')

  it('accepts the folder, index.html, config.js or a nested folder', () => {
    expect(findLocalBookRoot(root)).toBe(root)
    expect(findLocalBookRoot(join(root, 'index.html'))).toBe(root)
    expect(findLocalBookRoot(join(root, 'javascript', 'config.js'))).toBe(root)
    expect(findLocalBookRoot(join(root, 'files', 'large'))).toBe(root)
  })

  it('returns null for missing paths', () => {
    expect(findLocalBookRoot(join(root, 'nope'))).toBeNull()
  })

  it('resolveSource picks the right kind', () => {
    expect(resolveSource(root)).toEqual({ kind: 'local', rootDir: root })
    expect(resolveSource('https://online.fliphtml5.com/a1/b2/')).toEqual({
      kind: 'remote',
      baseUrl: 'https://online.fliphtml5.com/a1/b2/'
    })
    expect(() => resolveSource('https://example.com/x/y')).toThrow(SourceError)
  })
})
