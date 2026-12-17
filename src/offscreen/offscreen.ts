import browser from 'webextension-polyfill'
import { encodeGrid, encodeScreenshot } from './encode'
import type { GridRect, StyleGrid } from '../background/find-style'

export type ImageRequest =
  | { type: 'encode-grid'; style: StyleGrid }
  | { type: 'encode-screenshot'; dataUrl: string; rect: GridRect }
  | { type: 'release-image'; url: string }

export type ImageResponse = { url: string } | { error: string }

function exportImage(image: Promise<Blob>): Promise<ImageResponse> {
  return image
    .then((blob) => ({ url: URL.createObjectURL(blob) }))
    .catch((error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }))
}

browser.runtime.onMessage.addListener((message: unknown) => {
  if (!message || typeof message !== 'object' || !('type' in message)) return undefined
  const request = message as ImageRequest
  switch (request.type) {
    case 'encode-grid':
      return exportImage(encodeGrid(request.style))
    case 'encode-screenshot':
      return exportImage(encodeScreenshot(request.dataUrl, request.rect))
    case 'release-image':
      URL.revokeObjectURL(request.url)
      return Promise.resolve()
    default:
      return undefined
  }
})
