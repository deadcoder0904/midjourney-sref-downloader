import { afterEach, expect, it } from 'bun:test'
import { findStyleGrid } from '../../src/background/find-style'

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
const grid = {
  checkVisibility: () => true,
  getBoundingClientRect: () => ({
    left: 10,
    top: 20,
    right: 410,
    bottom: 320,
    width: 400,
    height: 300,
  }),
}

function image(code: string, name: string, tile = true) {
  return { src: `${cdn}${code}/${name}_640_N.webp`, closest: () => (tile ? grid : null) }
}

function showImages(images: ReturnType<typeof image>[]) {
  Object.defineProperties(globalThis, {
    document: { value: { querySelectorAll: () => images }, configurable: true },
    innerWidth: { value: 500, configurable: true },
    innerHeight: { value: 400, configurable: true },
  })
}

afterEach(() => {
  for (const key of ['document', 'innerWidth', 'innerHeight'])
    Reflect.deleteProperty(globalThis, key)
})

it('keeps the visible grid’s eight tiles in page order and associates the right combined image', () => {
  const tiles = subjects.map((name) => image('4032553948', name))
  const combined = image('4032553948', 'grid_4x2', false)
  showImages([image('123456789', 'grid_4x2', false), combined, ...tiles, combined])

  expect(findStyleGrid()).toEqual({
    sref: '4032553948',
    tiles: tiles.map(({ src }) => src),
    combinedUrl: combined.src,
    rect: { left: 10, top: 20, right: 410, bottom: 320, viewportWidth: 500, viewportHeight: 400 },
  })
})

it('rejects an ambiguous selection when only combined images for different styles are present', () => {
  showImages([image('4032553948', 'grid_4x2', false), image('123456789', 'grid_4x2', false)])
  expect(findStyleGrid()).toEqual({ error: 'Open one style’s detail view, then try again.' })
})
