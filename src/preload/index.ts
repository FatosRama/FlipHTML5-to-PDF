import { contextBridge } from 'electron'

const api = {
  version: process.versions.electron
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
