/** Where a flipbook comes from. */
export type BookSource =
  | { kind: 'remote'; /** Book root, always ends with "/" */ baseUrl: string }
  | { kind: 'local'; /** Absolute path of the extracted book folder */ rootDir: string }

/** One page of the book with the image locations to try, best first. */
export interface PageRef {
  /** 1-based page number */
  number: number
  /** URLs (remote) or absolute file paths (local), in order of preference */
  candidates: string[]
}

export interface BookManifest {
  title: string
  source: BookSource
  pages: PageRef[]
}
