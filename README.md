# FlipToPDF

A desktop app that converts [FlipHTML5](https://fliphtml5.com) flipbooks into PDF files.

Paste a book link (or pick a downloaded book folder), click **Convert to PDF**, and choose where to save it. Every page is
downloaded at full resolution and placed on its own PDF page.

> Only convert books you own or have permission to download. Respect the publisher's copyright and FlipHTML5's terms.

## Features

- **Online books**: `https://online.fliphtml5.com/<user>/<book>/` and `https://fliphtml5.com/<user>/<book>/<title>/` links
- **Offline books**: folders exported or downloaded from FlipHTML5 (containing `javascript/config.js` or `files/large/`)
- **Encrypted page lists**: newer books encrypt their page list. The app decodes it with FlipHTML5's own decoder,
  which runs in an isolated, sandboxed hidden window.
- **Fallbacks**: if there is no usable config, the app scans for numbered page images (`files/large/1.jpg`, …)
- Full-resolution pages. WebP pages are converted to high-quality JPEG; JPEG and PNG pages are embedded unchanged.
- Parallel downloads with retries, a progress bar (also on the taskbar), and cancel
- Drag and drop links or folders onto the window
- Headless command-line mode for scripting

## Download / install

Build the installer yourself (see below). `npm run dist:win` produces:

- `release/<version>/FlipToPDF-Setup-<version>.exe`: installer
- `release/<version>/FlipToPDF-<version>-portable.exe`: single portable executable

## Development

Requirements: Node.js 22+ and npm.

```bash
npm install        # install dependencies
npm run dev        # start the app with hot reload
npm test           # run unit tests (vitest)
npm run typecheck  # type-check main, preload and renderer
npm run build      # production build into out/
npm run dist:win   # package a Windows installer + portable exe into release/
```

### Command-line mode

```bash
FlipToPDF.exe --out "C:\Books\brochure.pdf" --convert "https://online.fliphtml5.com/abcde/fghi/"
FlipToPDF.exe --convert "C:\Downloads\my-flipbook"
```

When the input is a link, put `--out` **before** `--convert`. As a security measure, Electron refuses command lines
with switches after a URL. Without `--out`, the PDF is saved in the current folder and named after the book.

During development: `npx electron . --out book.pdf --convert <link>` (after `npm run build`).

## Tech stack

| Concern         | Choice                                                       |
| --------------- | ------------------------------------------------------------ |
| Desktop shell   | [Electron](https://www.electronjs.org/)                      |
| UI              | [React](https://react.dev/) + TypeScript                     |
| Build tooling   | [electron-vite](https://electron-vite.org/) (Vite)           |
| PDF generation  | [pdf-lib](https://pdf-lib.js.org/)                           |
| Image decoding  | [sharp](https://sharp.pixelplumbing.com/) (WebP → JPEG)      |
| Tests           | [Vitest](https://vitest.dev/)                                |
| Packaging       | [electron-builder](https://www.electron.build/)              |

## How it works

```
src/
├── main/                      Electron main process (Node)
│   ├── index.ts               window setup, GUI vs. CLI mode
│   ├── ipc.ts                 IPC handlers (load, save dialog, convert, cancel)
│   ├── cli.ts                 headless --convert mode
│   ├── converter.ts           input → manifest → PDF file
│   ├── fliphtml5/
│   │   ├── source.ts          link / folder detection and normalisation
│   │   ├── config.ts          javascript/config.js parsing
│   │   ├── loader.ts          builds the page manifest (+ fallbacks)
│   │   ├── sandbox.ts         hidden sandboxed window for the deString decoder
│   │   └── http.ts            fetch with retries
│   └── pdf/
│       ├── images.ts          format detection and WebP → JPEG
│       └── builder.ts         parallel download and PDF assembly
├── preload/                   contextBridge API (window.api)
├── renderer/                  React UI
└── shared/                    types shared across processes
```

1. The input is resolved into a remote base URL (`https://online.fliphtml5.com/<user>/<book>/`) or a local folder.
2. `javascript/config.js` is read. Its `fliphtml5_pages` entry lists each page's images (`n`). In newer books the
   list is an encrypted string. It is decoded by loading FlipHTML5's `deString.js` (Emscripten/WebAssembly) into a
   hidden `BrowserWindow` with sandboxing, context isolation, no Node.js access, and an in-memory session.
3. Page images are downloaded in parallel and converted where needed, then each one is drawn on a PDF page that
   matches the image size.

## Security notes

- The renderer runs with `sandbox`, `contextIsolation`, no `nodeIntegration` and a strict Content Security Policy.
- Remote scripts (config.js, FlipHTML5's decoder) never run in the main process. They run only in the separate
  sandboxed window.
- Local image paths taken from a config are kept inside the book folder.
- The renderer can only open the PDF the app has just written, not arbitrary paths.

## License

MIT
