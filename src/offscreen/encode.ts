import type { GridRect, StyleGrid } from '../background/find-style'

async function loadImage(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`Image request failed (HTTP ${response.status}).`)
  return createImageBitmap(await response.blob())
}

function canvasFor(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Chrome could not create the PNG canvas.')
  return { canvas, context }
}

async function composeTiles(urls: string[]) {
  const results = await Promise.allSettled(urls.map(loadImage))
  const images = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
  try {
    const failure = results.find((result) => result.status === 'rejected')
    if (failure)
      throw new Error('Midjourney did not serve all eight source images.', {
        cause: failure.reason,
      })

    const { width, height } = images[0]
    if (images.some((image) => image.width !== width || image.height !== height)) {
      throw new Error('The source images have different dimensions.')
    }

    const { canvas, context } = canvasFor(width * 4, height * 2)
    images.forEach((image, index) => {
      context.drawImage(image, (index % 4) * width, Math.floor(index / 4) * height)
    })
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    images.forEach((image) => image.close())
  }
}

export async function encodeGrid({ tiles, combinedUrl }: StyleGrid) {
  if (tiles.length === 8) {
    try {
      return await composeTiles(tiles)
    } catch (error) {
      if (!combinedUrl) throw error
    }
  }
  if (!combinedUrl) throw new Error('The source grid is incomplete.')

  const image = await loadImage(combinedUrl)
  try {
    const { canvas, context } = canvasFor(image.width, image.height)
    context.drawImage(image, 0, 0)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    image.close()
  }
}

export async function encodeScreenshot(dataUrl: string, rect: GridRect) {
  const image = await loadImage(dataUrl)
  try {
    const scaleX = image.width / rect.viewportWidth
    const scaleY = image.height / rect.viewportHeight
    const left = Math.round(rect.left * scaleX)
    const top = Math.round(rect.top * scaleY)
    const width = Math.round(rect.right * scaleX) - left
    const height = Math.round(rect.bottom * scaleY) - top
    const { canvas, context } = canvasFor(width, height)
    context.drawImage(image, left, top, width, height, 0, 0, width, height)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    image.close()
  }
}
