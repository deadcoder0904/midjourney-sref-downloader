import type { GridRect, StyleGrid } from '../background/find-style'

const STYLE_PATH_RE = /^(\/styles_v\d+\/\d+_(\d+)\/)\w+\.(?:webp|png|jpe?g)$/i

export type HoveredStyleTarget = {
  element: HTMLElement
  style: StyleGrid
}

export function parseStyleImageUrl(rawUrl: string): {
  folder: string
  sref: string
  href: string
  isCombined: boolean
} | null {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return null
  }
  if (url.origin !== 'https://cdn.midjourney.com') return null
  const match = url.pathname.match(STYLE_PATH_RE)
  if (!match) return null
  const [, folder, sref] = match
  return {
    folder,
    sref,
    href: url.href,
    isCombined: url.pathname.startsWith(folder + 'grid_4x2_'),
  }
}

function getVisibleRect(element: HTMLElement): GridRect | undefined {
  if (typeof element.checkVisibility === 'function' && !element.checkVisibility()) return undefined
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect()
  if (
    width > 0 &&
    height > 0 &&
    left >= 0 &&
    top >= 0 &&
    right <= innerWidth &&
    bottom <= innerHeight
  ) {
    return {
      left,
      top,
      right,
      bottom,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
    }
  }
  return undefined
}

function findCombinedUrlForFolder(folder: string): string | undefined {
  for (const image of document.querySelectorAll<HTMLImageElement>('img[src]')) {
    const parsed = parseStyleImageUrl(image.currentSrc || image.src)
    if (parsed && parsed.folder === folder && parsed.isCombined) return parsed.href
  }
  return undefined
}

function extractEightTileGrid(grid: HTMLElement): StyleGrid | null {
  let folder: string | undefined
  let sref: string | undefined
  const urls: string[] = []

  for (const image of grid.querySelectorAll<HTMLImageElement>('img[src]')) {
    const parsed = parseStyleImageUrl(image.currentSrc || image.src)
    if (!parsed || parsed.isCombined) continue
    folder ??= parsed.folder
    sref ??= parsed.sref
    if (parsed.folder === folder) urls.push(parsed.href)
  }

  if (!folder || !sref || urls.length !== 8 || new Set(urls).size !== 8) return null
  return {
    sref,
    tiles: urls,
    combinedUrl: findCombinedUrlForFolder(folder),
    rect: getVisibleRect(grid),
  }
}

function findVisibleGridForFolder(folder: string): HoveredStyleTarget | null {
  for (const grid of document.querySelectorAll<HTMLElement>('.grid.grid-cols-4.grid-rows-2')) {
    if (typeof grid.checkVisibility === 'function' && !grid.checkVisibility()) continue
    const style = extractEightTileGrid(grid)
    if (style && style.tiles[0]?.includes(folder)) return { element: grid, style }
  }
  return null
}

function containsPoint(rect: DOMRect, x: number, y: number): boolean {
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    x >= rect.left &&
    x <= rect.right &&
    y >= rect.top &&
    y <= rect.bottom
  )
}

export function resolveHoveredStyle(
  elementsAtPoint: readonly Element[],
  pointX: number,
  pointY: number
): HoveredStyleTarget | null {
  const checkedGrids = new Set<HTMLElement>()

  // 1. Prefer an 8-tile style preview grid when hovering over a style detail view.
  for (const el of elementsAtPoint) {
    const grid = el.closest<HTMLElement>('.grid.grid-cols-4.grid-rows-2')
    if (!grid || checkedGrids.has(grid)) continue
    checkedGrids.add(grid)
    const style = extractEightTileGrid(grid)
    if (style) return { element: grid, style }
  }

  // 2. Check for a directly stacked Midjourney SREF image under the pointer.
  for (const el of elementsAtPoint) {
    if (!(el instanceof HTMLElement) || el.tagName !== 'IMG') continue
    const image = el as HTMLImageElement
    const parsed = parseStyleImageUrl(image.currentSrc || image.src)
    if (!parsed) continue
    if (parsed.isCombined) {
      const fullGrid = findVisibleGridForFolder(parsed.folder)
      if (fullGrid) return fullGrid
      return {
        element: image,
        style: {
          sref: parsed.sref,
          tiles: [],
          combinedUrl: parsed.href,
          rect: getVisibleRect(image),
        },
      }
    }
  }

  // 3. Fallback for cards whose SREF <img> has pointer-events: none beneath a hover overlay.
  for (const el of elementsAtPoint) {
    if (!(el instanceof HTMLElement)) continue
    const rect = el.getBoundingClientRect()
    if (rect.width > innerWidth * 0.95 && rect.height > innerHeight * 0.95) continue
    const images = el.querySelectorAll<HTMLImageElement>('img[src]')
    if (images.length === 0 || images.length > 9) continue

    for (const image of images) {
      if (!containsPoint(image.getBoundingClientRect(), pointX, pointY)) continue
      const parsed = parseStyleImageUrl(image.currentSrc || image.src)
      if (!parsed) continue
      const grid = image.closest<HTMLElement>('.grid.grid-cols-4.grid-rows-2')
      if (grid) {
        const style = extractEightTileGrid(grid)
        if (style) return { element: grid, style }
      }
      if (parsed.isCombined) {
        return {
          element: image,
          style: {
            sref: parsed.sref,
            tiles: [],
            combinedUrl: parsed.href,
            rect: getVisibleRect(image),
          },
        }
      }
    }
  }

  return null
}
