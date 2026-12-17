export type GridRect = {
  left: number
  top: number
  right: number
  bottom: number
  viewportWidth: number
  viewportHeight: number
}

export type StyleGrid = {
  sref: string
  tiles: string[]
  combinedUrl?: string
  rect?: GridRect
}

// Chrome serializes this function to run it in the active tab.
export function findStyleGrid(): StyleGrid | { error: string } {
  const sources = new Map<
    string,
    { sref: string; combinedUrl?: string; grid?: HTMLElement; tiles: string[] }
  >()
  const tileGroups = new Map<HTMLElement, { folder: string; urls: string[] }>()

  for (const image of document.querySelectorAll<HTMLImageElement>('img[src]')) {
    const url = new URL(image.currentSrc || image.src)
    if (url.origin !== 'https://cdn.midjourney.com') continue

    const match = url.pathname.match(/^(\/styles_v\d+\/\d+_(\d+)\/)\w+\.webp$/i)
    if (!match) continue
    const [, folder, sref] = match
    const source = sources.get(folder) ?? { sref, tiles: [] }
    sources.set(folder, source)

    if (url.pathname.startsWith(folder + 'grid_4x2_')) {
      source.combinedUrl ??= url.href
      continue
    }

    const grid = image.closest<HTMLElement>('.grid.grid-cols-4.grid-rows-2')
    if (!grid) continue
    const group = tileGroups.get(grid) ?? { folder, urls: [] }
    if (group.folder === folder) group.urls.push(url.href)
    tileGroups.set(grid, group)
  }

  for (const [grid, group] of tileGroups) {
    if (group.urls.length !== 8 || new Set(group.urls).size !== 8) continue
    const source = sources.get(group.folder)
    if (!source || (source.grid && source.grid.checkVisibility())) continue
    source.grid = grid
    source.tiles = group.urls
  }

  const candidates = [...sources.values()].filter(
    (source) => source.tiles.length || source.combinedUrl
  )
  const visible = candidates.filter((source) => source.grid?.checkVisibility())
  const matches = visible.length ? visible : candidates
  if (matches.length !== 1) {
    return {
      error: matches.length
        ? 'Open one style’s detail view, then try again.'
        : 'Open a Midjourney style preview with an eight-image grid, then try again.',
    }
  }

  const { sref, tiles, combinedUrl, grid } = matches[0]
  const result: StyleGrid = { sref, tiles, combinedUrl }
  if (grid?.checkVisibility()) {
    const { left, top, right, bottom, width, height } = grid.getBoundingClientRect()
    if (
      width > 0 &&
      height > 0 &&
      left >= 0 &&
      top >= 0 &&
      right <= innerWidth &&
      bottom <= innerHeight
    ) {
      result.rect = {
        left,
        top,
        right,
        bottom,
        viewportWidth: innerWidth,
        viewportHeight: innerHeight,
      }
    }
  }
  return result
}
