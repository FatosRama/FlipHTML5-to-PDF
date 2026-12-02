import sharp from 'sharp'

export type EmbeddableImage = { format: 'jpg' | 'png'; data: Uint8Array }

export type ImageFormat = 'jpg' | 'png' | 'webp' | 'gif' | 'bmp' | 'unknown'

/** Detects an image format from its magic bytes. */
export function detectFormat(data: Uint8Array): ImageFormat {
  const b = data
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'webp'
  if (b.length >= 6 && ascii(b, 0, 3) === 'GIF') return 'gif'
  if (b.length >= 2 && ascii(b, 0, 2) === 'BM') return 'bmp'
  return 'unknown'
}

/**
 * Returns an image pdf-lib can embed. JPEG and PNG pass through untouched;
 * anything else (FlipHTML5 commonly serves WebP) is re-encoded as JPEG.
 */
export async function toEmbeddable(data: Uint8Array, jpegQuality = 92): Promise<EmbeddableImage> {
  const format = detectFormat(data)
  if (format === 'jpg' || format === 'png') return { format, data }
  if (format === 'unknown') throw new Error('Downloaded file is not an image')

  const jpeg = await sharp(data, { animated: false })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: jpegQuality, mozjpeg: true })
    .toBuffer()
  return { format: 'jpg', data: new Uint8Array(jpeg) }
}

function ascii(data: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...data.subarray(start, end))
}
