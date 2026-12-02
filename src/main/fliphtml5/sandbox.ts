import { BrowserWindow, session } from 'electron'
import type { ConfigHelpers } from './loader'

/**
 * FlipHTML5 ships the decoder for encrypted page lists as an Emscripten module
 * (deString.js + WebAssembly). Instead of re-implementing it, we load it in a
 * hidden, fully sandboxed window with no Node access and call it from there.
 * The same window is used to evaluate config.js files that aren't plain JSON,
 * so remote scripts never run in the privileged main process.
 */
const DESTRING_SCRIPTS = [
  'https://static.fliphtml5.com/resourceFiles/html5_templates/js/jquery-4.0.0.min.js',
  'https://static.fliphtml5.com/resourceFiles/html5_templates/js/deString.js'
]
const TIMEOUT_MS = 20_000
const PARTITION = 'fliphtml5-sandbox' // in-memory, isolated from the app session

export class SandboxHelpers implements ConfigHelpers {
  private window: BrowserWindow | null = null
  private decoderReady: Promise<void> | null = null

  async evaluateConfig(script: string): Promise<unknown> {
    const win = await this.getWindow()
    const json: unknown = await withTimeout(
      win.webContents.executeJavaScript(
        `(() => {
          const source = ${JSON.stringify(script)};
          (0, eval)(source);
          const cfg = typeof htmlConfig !== 'undefined' ? htmlConfig : null;
          return cfg ? JSON.stringify(cfg) : null;
        })()`
      ),
      'Evaluating config.js'
    )
    return typeof json === 'string' ? JSON.parse(json) : null
  }

  async decryptPages(encrypted: string): Promise<unknown> {
    const win = await this.getWindow()
    await this.ensureDecoder(win)
    return withTimeout(
      win.webContents.executeJavaScript(
        `(() => {
          try {
            const ptr = allocateUTF8(${JSON.stringify(encrypted)});
            const out = Module._DeString(ptr);
            return UTF8ToString(out);
          } catch (e) {
            return { error: String(e && e.message || e) };
          }
        })()`
      ).then((value: unknown) => {
        if (value && typeof value === 'object' && 'error' in value) {
          throw new Error(`Decoder error: ${String((value as { error: unknown }).error)}`)
        }
        return value
      }),
      'Decoding the page list'
    )
  }

  dispose(): void {
    if (this.window && !this.window.isDestroyed()) this.window.destroy()
    this.window = null
    this.decoderReady = null
  }

  private async getWindow(): Promise<BrowserWindow> {
    if (this.window && !this.window.isDestroyed()) return this.window

    const ses = session.fromPartition(PARTITION)
    ses.setPermissionRequestHandler((_wc, _perm, callback) => callback(false))

    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        session: ses,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        images: false
      }
    })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    await win.loadURL('about:blank')

    this.window = win
    this.decoderReady = null
    return win
  }

  private ensureDecoder(win: BrowserWindow): Promise<void> {
    if (!this.decoderReady) {
      this.decoderReady = withTimeout(
        win.webContents.executeJavaScript(
          `(async () => { try {
            const load = (src) => new Promise((resolve, reject) => {
              const el = document.createElement('script');
              el.src = src;
              el.onload = resolve;
              el.onerror = () => reject(new Error('Failed to load ' + src));
              document.head.appendChild(el);
            });
            for (const src of ${JSON.stringify(DESTRING_SCRIPTS)}) await load(src);
            const started = Date.now();
            // _DeString exists as a wrapper immediately; wait until the wasm runtime is up.
            const ready = () => window.Module && (Module.isReady || Module.calledRun) &&
              Module._DeString && window.allocateUTF8 && window.UTF8ToString;
            while (!ready()) {
              if (Date.now() - started > ${TIMEOUT_MS - 2000}) throw new Error('Decoder did not initialise');
              await new Promise((r) => setTimeout(r, 100));
            }
            return true;
          } catch (e) { return { error: String(e && e.message || e) }; } })()`
        ),
        'Loading the FlipHTML5 decoder'
      ).then(
        (value: unknown) => {
          if (value && typeof value === 'object' && 'error' in value) {
            throw new Error(`Could not load the FlipHTML5 decoder: ${String((value as { error: unknown }).error)}`)
          }
        },
        (err: unknown) => {
          this.decoderReady = null
          throw err
        }
      )
    }
    return this.decoderReady
  }
}

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), TIMEOUT_MS)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err: unknown) => {
        clearTimeout(timer)
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    )
  })
}
