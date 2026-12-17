# midjourney-sref-downloader

Export Midjourney style reference (`--sref`) grids as a single lossless PNG. On style detail pages, the eight preview images are composed in page order across four columns and two rows.

## Load in Chrome

1. If you need to rebuild, run `bun install` and `bun run build:chrome`.
2. Open [Chrome extensions](chrome://extensions), enable **Developer mode**, and click **Load unpacked**.
3. Select this project's `dist/chrome` folder.

## Where it works

- **Browse all SREFs:** Go to [midjourney.com/explore](https://www.midjourney.com/explore) to see style references.
- **Style detail pages (`/styles/...`):** Clicking a style opens its detail route (for example, `https://www.midjourney.com/styles/0_4032553948`) with the full eight-image preview grid.

## Download a style

You can download an SREF in two ways:

1. **Hover button on the SREF (recommended):** Hover over any SREF card on `midjourney.com/explore` or over the eight-image grid on a `/styles/...` page, then click the floating extension icon button in the top-right corner of the SREF. It downloads immediately without opening the toolbar popup or triggering Midjourney's zoom-in view.
2. **Extension popup:** Open a `/styles/...` detail page (such as `https://www.midjourney.com/styles/0_4032553948`), click the extension icon in Chrome's toolbar, and click **Download SREF grid**.

Chrome saves files under `Downloads/midjourney/`, for example `sref-4032553948.png`. Repeated downloads receive a unique name.

The extension composes the eight source images at their native dimensions when available. If a tile is unavailable (or when downloading from a card preview), it uses Midjourney's prebuilt `grid_4x2` image served by the CDN. Both paths encode a lossless PNG for you to compress later.

If neither CDN source is available, keep the full style grid visible in the active tab. The extension crops the rendered grid to a separate `sref-4032553948-screenshot.png` at the screen's captured resolution.

## Development

Run `bun run dev` for a watch build, `bun run check` for typecheck and tests, `bun run lint` for linting, `bun run fmt` for formatting, or `bun run zip:chrome` to package the built extension.
