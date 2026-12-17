import { afterEach, expect, it } from 'bun:test'
import { parseStyleImageUrl, resolveHoveredStyle } from '../../src/content/sref-target'

const subjects = [
  'portrait',
  'landscape',
  'still_life',
  'hot_cup_of_coffee',
  'tree',
  'house',
  'animal',
  'street_scene',
]
const cdn = 'https://cdn.midjourney.com/styles_v8/0_'

class MockElement {
  tagName: string
  src: string
  currentSrc: string
  rect: DOMRect
  parentGrid: MockElement | null
  childrenImages: MockElement[]

  constructor(options: {
    tagName?: string
    src?: string
    rect?: Partial<DOMRect>
    parentGrid?: MockElement | null
    childrenImages?: MockElement[]
  }) {
    this.tagName = options.tagName ?? 'DIV'
    this.src = options.src ?? ''
    this.currentSrc = this.src
    this.rect = {
      left: 10,
      top: 20,
      right: 410,
      bottom: 320,
      width: 400,
      height: 300,
      x: 10,
      y: 20,
      toJSON: () => ({}),
      ...options.rect,
    } as DOMRect
    this.parentGrid = options.parentGrid ?? null
    this.childrenImages = options.childrenImages ?? []
  }

  checkVisibility() {
    return true
  }

  getBoundingClientRect() {
    return this.rect
  }

  closest(selector: string) {
    if (selector === '.grid.grid-cols-4.grid-rows-2') return this.parentGrid
    return null
  }

  querySelectorAll() {
    return this.childrenImages
  }
}

function setupGlobals(allImages: MockElement[], grids: MockElement[] = []) {
  Object.defineProperties(globalThis, {
    HTMLElement: { value: MockElement, configurable: true },
    document: {
      value: {
        querySelectorAll: (selector: string) =>
          selector === '.grid.grid-cols-4.grid-rows-2' ? grids : allImages,
      },
      configurable: true,
    },
    innerWidth: { value: 1280, configurable: true },
    innerHeight: { value: 800, configurable: true },
  })
}

afterEach(() => {
  for (const key of ['HTMLElement', 'document', 'innerWidth', 'innerHeight'])
    Reflect.deleteProperty(globalThis, key)
})

it('parses Midjourney style tile and combined grid URLs', () => {
  expect(parseStyleImageUrl(`${cdn}4032553948/grid_4x2_640_N.webp`)).toEqual({
    folder: '/styles_v8/0_4032553948/',
    sref: '4032553948',
    href: `${cdn}4032553948/grid_4x2_640_N.webp`,
    isCombined: true,
  })
  expect(parseStyleImageUrl(`${cdn}4032553948/portrait_640_N.webp`)).toEqual({
    folder: '/styles_v8/0_4032553948/',
    sref: '4032553948',
    href: `${cdn}4032553948/portrait_640_N.webp`,
    isCombined: false,
  })
  expect(parseStyleImageUrl('https://example.com/styles_v8/0_4032553948/grid_4x2.webp')).toBeNull()
})

it('resolves an hovered 8-tile style detail grid even underneath a zoom overlay', () => {
  const grid = new MockElement({ tagName: 'DIV' })
  grid.parentGrid = grid
  const tiles = subjects.map(
    (name) =>
      new MockElement({
        tagName: 'IMG',
        src: `${cdn}4032553948/${name}_640_N.webp`,
        parentGrid: grid,
      })
  )
  grid.childrenImages = tiles
  const combined = new MockElement({
    tagName: 'IMG',
    src: `${cdn}4032553948/grid_4x2_640_N.webp`,
  })
  const zoomOverlay = new MockElement({ tagName: 'BUTTON', parentGrid: grid })

  setupGlobals([combined, ...tiles], [grid])

  const resolved = resolveHoveredStyle(
    [zoomOverlay as unknown as Element, grid as unknown as Element],
    100,
    100
  )
  expect(resolved?.element).toBe(grid as unknown as HTMLElement)
  expect(resolved?.style).toEqual({
    sref: '4032553948',
    tiles: tiles.map((tile) => tile.src),
    combinedUrl: combined.src,
    rect: {
      left: 10,
      top: 20,
      right: 410,
      bottom: 320,
      viewportWidth: 1280,
      viewportHeight: 800,
    },
  })
})

it('resolves a single hovered SREF card on /explore when multiple SREFs are on the page', () => {
  const firstCardImg = new MockElement({
    tagName: 'IMG',
    src: `${cdn}1111111111/grid_4x2_640_N.webp`,
    rect: { left: 10, top: 20, right: 310, bottom: 220, width: 300, height: 200 },
  })
  const secondCardImg = new MockElement({
    tagName: 'IMG',
    src: `${cdn}4032553948/grid_4x2_640_N.webp`,
    rect: { left: 330, top: 20, right: 630, bottom: 220, width: 300, height: 200 },
  })

  setupGlobals([firstCardImg, secondCardImg])

  const resolved = resolveHoveredStyle([secondCardImg as unknown as Element], 400, 100)
  expect(resolved?.element).toBe(secondCardImg as unknown as HTMLElement)
  expect(resolved?.style).toEqual({
    sref: '4032553948',
    tiles: [],
    combinedUrl: secondCardImg.src,
    rect: {
      left: 330,
      top: 20,
      right: 630,
      bottom: 220,
      viewportWidth: 1280,
      viewportHeight: 800,
    },
  })
})
