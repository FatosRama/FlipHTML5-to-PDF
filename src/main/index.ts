import { join } from 'node:path'
import { app, BrowserWindow, shell } from 'electron'
import { parseCliArgs, runCli } from './cli'
import { registerIpc } from './ipc'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  const win = new BrowserWindow({
    width: 900,
    height: 680,
    minWidth: 720,
    minHeight: 560,
    show: false,
    title: 'FlipToPDF',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow = win
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
    // The hidden decoder window would otherwise keep the app alive.
    if (process.platform !== 'darwin') app.quit()
  })
  win.once('ready-to-show', () => win.show())

  // The app UI never navigates away from its own page.
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  // Open external links in the user's browser instead of inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

let cliArgs: ReturnType<typeof parseCliArgs> = null
try {
  cliArgs = parseCliArgs(process.argv)
} catch (err) {
  console.error((err as Error).message)
  app.exit(2)
}

if (cliArgs) {
  // Headless mode: FlipToPDF --convert <link-or-folder> [--out file.pdf]
  const args = cliArgs
  app.on('window-all-closed', () => {}) // keep running while the hidden decoder window closes
  void app.whenReady().then(async () => app.exit(await runCli(args)))
} else {
  app.whenReady().then(() => {
    registerIpc(() => mainWindow)
    createWindow()
    app.on('activate', () => {
      if (!mainWindow) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
