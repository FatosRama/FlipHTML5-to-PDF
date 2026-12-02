import type { FlipApi } from '../shared/ipc'

declare global {
  interface Window {
    api: FlipApi
  }
}
