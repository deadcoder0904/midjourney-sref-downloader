import browser from 'webextension-polyfill'
import { findStyleGrid } from './find-style'
import type { GridRect, StyleGrid } from './find-style'
import type { ImageRequest, ImageResponse } from '../offscreen/offscreen'

const offscreenPage = 'offscreen.html'
const chrome = (
  globalThis as typeof globalThis & {
    chrome: {
      offscreen: {
        createDocument(options: {
          url: string
          reasons: ['BLOBS']
          justification: string
        }): Promise<void>
      }
      downloads?: {
        onDeterminingFilename?: {
          addListener(
            callback: (
              item: { id: number; url: string; filename: string; byExtensionId?: string },
              suggest: (suggestion?: {
                filename: string
                conflictAction?: 'uniquify' | 'overwrite' | 'prompt'
              }) => void
            ) => void
          ): void
        }
      }
    }
  }
).chrome

const pendingFilenames = new Map<string, string>()

chrome.downloads?.onDeterminingFilename?.addListener((item, suggest) => {
  const target = pendingFilenames.get(item.url)
  if (!target) return
  pendingFilenames.delete(item.url)
  suggest({ filename: target, conflictAction: 'uniquify' })
})

let creatingDocument: Promise<void> | undefined

async function ensureOffscreenPage() {
  creatingDocument ??= (async () => {
    const contexts = await browser.runtime.getContexts({
      documentUrls: [browser.runtime.getURL(offscreenPage)],
    })
    if (contexts.length) return
    await chrome.offscreen.createDocument({
      url: offscreenPage,
      reasons: ['BLOBS'],
      justification: 'Keep the generated PNG available while Chrome saves it.',
    })
  })().finally(() => {
    creatingDocument = undefined
  })
  await creatingDocument
}

async function getStyle(tabId: number): Promise<StyleGrid> {
  const [injection] = await browser.scripting.executeScript({
    target: { tabId },
    func: findStyleGrid,
  })
  const result = injection?.result as ReturnType<typeof findStyleGrid> | undefined
  if (!result) throw new Error('Chrome could not read the style preview.')
  if ('error' in result) throw new Error(result.error)
  return result
}

async function requestImage(request: ImageRequest): Promise<ImageResponse> {
  return (await browser.runtime.sendMessage(request)) as ImageResponse
}

async function captureGrid(tabId: number, windowId: number, sref: string, knownRect?: GridRect) {
  let rect = knownRect
  if (!rect) {
    const style = await getStyle(tabId)
    if (style.sref !== sref || !style.rect) {
      throw new Error(
        'The CDN images were unavailable. Keep the entire style grid visible and try again.'
      )
    }
    rect = style.rect
  }

  const [before] = await browser.tabs.query({ active: true, windowId })
  if (before?.id !== tabId) throw new Error('Return to the style tab and try again.')
  const dataUrl = await browser.tabs.captureVisibleTab(windowId, { format: 'png' })
  const [after] = await browser.tabs.query({ active: true, windowId })
  if (after?.id !== tabId || after.url !== before.url) {
    throw new Error('The style tab changed. Try the download again.')
  }
  if (!knownRect) {
    const capturedStyle = await getStyle(tabId)
    if (
      capturedStyle.sref !== sref ||
      JSON.stringify(capturedStyle.rect) !== JSON.stringify(rect)
    ) {
      throw new Error('The style grid moved during capture. Keep the grid visible and try again.')
    }
  }
  return requestImage({ type: 'encode-screenshot', dataUrl, rect })
}

async function releaseImage(url: string) {
  await browser.runtime.sendMessage({ type: 'release-image', url } satisfies ImageRequest)
}

browser.downloads.onChanged.addListener(({ id, state }) => {
  if (state?.current !== 'complete' && state?.current !== 'interrupted') return
  void browser.downloads
    .search({ id })
    .then(([item]) => {
      if (item?.url.startsWith('blob:' + browser.runtime.getURL(''))) {
        pendingFilenames.delete(item.url)
        return releaseImage(item.url)
      }
      return undefined
    })
    .catch(console.error)
})

function waitForDownload(id: number) {
  return new Promise<string>((resolve, reject) => {
    function finish(state: string, error?: string) {
      if (state === 'in_progress') return
      clearTimeout(timeout)
      browser.downloads.onChanged.removeListener(onChange)
      if (state === 'interrupted')
        reject(new Error(`Chrome interrupted the download (${error ?? 'unknown reason'}).`))
      else resolve(state)
    }
    function onChange(change: browser.Downloads.OnChangedDownloadDeltaType) {
      if (change.id === id && change.state?.current)
        finish(change.state.current, change.error?.current)
    }
    const timeout = setTimeout(() => finish('started'), 20_000)
    browser.downloads.onChanged.addListener(onChange)
    void browser.downloads
      .search({ id })
      .then(([item]) => {
        if (item) finish(item.state, item.error)
      })
      .catch(() => finish('started'))
  })
}

type DownloadSrefRequest = {
  type: 'download-sref'
  style: StyleGrid
}

function isDownloadSrefRequest(request: unknown): request is DownloadSrefRequest {
  if (!request || typeof request !== 'object') return false
  const record = request as Record<string, unknown>
  return (
    record.type === 'download-sref' && typeof record.style === 'object' && record.style !== null
  )
}

async function downloadGrid(options?: { style?: StyleGrid; tabId?: number; windowId?: number }) {
  let tabId = options?.tabId
  let windowId = options?.windowId
  if (tabId == null || windowId == null) {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true })
    if (
      tab?.id == null ||
      tab.windowId == null ||
      !tab.url ||
      !/^https:\/\/(?:www\.)?midjourney\.com\//i.test(tab.url)
    ) {
      throw new Error('Open a Midjourney style preview first.')
    }
    tabId = tab.id
    windowId = tab.windowId
  }

  const style = options?.style ?? (await getStyle(tabId))
  await ensureOffscreenPage()
  let image = await requestImage({ type: 'encode-grid', style })
  const screenshot = 'error' in image
  if (screenshot) {
    image = await captureGrid(tabId, windowId, style.sref, options?.style?.rect)
  }
  if ('error' in image) throw new Error(image.error)

  const filename = `sref-${style.sref}${screenshot ? '-screenshot' : ''}.png`
  const targetPath = `midjourney/${filename}`
  pendingFilenames.set(image.url, targetPath)
  const downloadId = await browser.downloads
    .download({
      url: image.url,
      filename: targetPath,
      conflictAction: 'uniquify',
      saveAs: false,
    })
    .catch(async (error: unknown) => {
      pendingFilenames.delete(image.url)
      await releaseImage(image.url)
      throw error
    })

  const state = await waitForDownload(downloadId)
  const [download] = await browser.downloads.search({ id: downloadId })
  const savedName = download?.filename.split(/[/\\]/).pop() || filename
  return {
    message: `${state === 'complete' ? 'Saved' : 'Download started for'} ${savedName}.${
      screenshot ? ' Used the visible grid because the CDN images were unavailable.' : ''
    }`,
  }
}

browser.runtime.onMessage.addListener((request: unknown, sender: browser.Runtime.MessageSender) => {
  if (request === 'download-sref') {
    return downloadGrid().catch((error: unknown) => ({
      error: error instanceof Error ? error.message : String(error),
    }))
  }
  if (isDownloadSrefRequest(request)) {
    return downloadGrid({
      style: request.style,
      tabId: sender.tab?.id,
      windowId: sender.tab?.windowId,
    }).catch((error: unknown) => ({
      error: error instanceof Error ? error.message : String(error),
    }))
  }
  return undefined
})
