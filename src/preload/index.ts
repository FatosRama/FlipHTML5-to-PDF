import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { IPC, type FlipApi, type ProgressEvent } from '@shared/ipc'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: FlipApi = {
  inspect: (input) => ipcRenderer.invoke(IPC.inspect, input),
  pickFolder: () => ipcRenderer.invoke(IPC.pickFolder),
  convert: (bookId) => ipcRenderer.invoke(IPC.convert, bookId),
  cancel: () => ipcRenderer.invoke(IPC.cancel),
  openResult: () => ipcRenderer.invoke(IPC.openResult),
  showResult: () => ipcRenderer.invoke(IPC.showResult),
  pathForFile: (file) => webUtils.getPathForFile(file),
  onProgress: (listener) => subscribe<ProgressEvent>(IPC.progress, listener),
  onLog: (listener) => subscribe<string>(IPC.log, listener)
}

contextBridge.exposeInMainWorld('api', api)
