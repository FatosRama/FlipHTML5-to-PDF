/**
 * Small HTTP helpers around the global fetch (available in Electron's main process).
 */

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const RETRIES = 3

export class HttpError extends Error {
  constructor(
    readonly url: string,
    readonly status: number
  ) {
    super(`Request failed (${status}) for ${url}`)
  }
}

function headersFor(url: string): Record<string, string> {
  const { origin } = new URL(url)
  return { 'User-Agent': USER_AGENT, Referer: `${origin}/`, Accept: '*/*' }
}

async function request(url: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
  let lastError: unknown
  for (let attempt = 0; attempt < RETRIES; attempt++) {
    signal?.throwIfAborted()
    try {
      const res = await fetch(url, {
        ...init,
        headers: { ...headersFor(url), ...(init.headers as Record<string, string> | undefined) },
        redirect: 'follow',
        signal
      })
      // Retry transient server errors only.
      if (res.status >= 500 && attempt < RETRIES - 1) {
        await res.body?.cancel()
        await delay(500 * (attempt + 1))
        continue
      }
      return res
    } catch (err) {
      if (signal?.aborted) throw err
      lastError = err
      await delay(500 * (attempt + 1))
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Network error for ${url}`)
}

export async function fetchText(url: string, signal?: AbortSignal): Promise<string | null> {
  const res = await request(url, {}, signal)
  if (res.status === 404 || res.status === 403) return null
  if (!res.ok) throw new HttpError(url, res.status)
  return res.text()
}

export async function fetchBuffer(url: string, signal?: AbortSignal): Promise<Buffer> {
  const res = await request(url, {}, signal)
  if (!res.ok) throw new HttpError(url, res.status)
  return Buffer.from(await res.arrayBuffer())
}

export async function urlExists(url: string, signal?: AbortSignal): Promise<boolean> {
  // A one-byte ranged GET works on CDNs that reject HEAD requests.
  const res = await request(url, { headers: { Range: 'bytes=0-0' } }, signal)
  await res.body?.cancel()
  return res.ok
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
