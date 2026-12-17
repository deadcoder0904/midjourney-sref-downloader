import browser from 'webextension-polyfill'
import { resolveHoveredStyle } from './sref-target'
import type { HoveredStyleTarget } from './sref-target'

const HOST_ATTR = 'data-mj-sref-downloader'

const BENTO_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="24" height="24" aria-hidden="true">
  <defs>
    <linearGradient id="mj-bento-blue" x1="18" y1="18" x2="56" y2="71" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#2563eb"/>
      <stop offset="1" stop-color="#38bdf8"/>
    </linearGradient>
    <linearGradient id="mj-bento-amber" x1="18" y1="78" x2="56" y2="110" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#f59e0b"/>
      <stop offset="1" stop-color="#fde047"/>
    </linearGradient>
    <linearGradient id="mj-bento-coral" x1="63" y1="18" x2="110" y2="50" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#f43f5e"/>
      <stop offset="1" stop-color="#fb923c"/>
    </linearGradient>
    <linearGradient id="mj-bento-emerald" x1="63" y1="57" x2="83" y2="110" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#059669"/>
      <stop offset="1" stop-color="#34d399"/>
    </linearGradient>
    <linearGradient id="mj-bento-purple" x1="90" y1="57" x2="110" y2="110" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#7c3aed"/>
      <stop offset="1" stop-color="#e879f9"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="120" height="120" rx="28" fill="#18181b"/>
  <rect x="5" y="5" width="118" height="118" rx="27" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="2"/>
  <rect x="18" y="18" width="38" height="53" rx="10" fill="url(#mj-bento-blue)"/>
  <rect x="18" y="78" width="38" height="32" rx="10" fill="url(#mj-bento-amber)"/>
  <rect x="63" y="18" width="47" height="32" rx="10" fill="url(#mj-bento-coral)"/>
  <rect x="63" y="57" width="20" height="53" rx="9" fill="url(#mj-bento-emerald)"/>
  <rect x="90" y="57" width="20" height="53" rx="9" fill="url(#mj-bento-purple)"/>
  <path d="M37 33.5c1.2 6.8 3.2 8.8 10 10-6.8 1.2-8.8 3.2-10 10-1.2-6.8-3.2-8.8-10-10 6.8-1.2 8.8-3.2 10-10z" fill="#ffffff" fill-opacity="0.92"/>
</svg>`

const DOWNLOAD_GLYPH = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M8 2.5v7.5m-3.25-3L8 10.25 11.25 7M3 13h10"/>
</svg>`

const CHECK_GLYPH = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M3.25 8.5 6.5 11.75 12.75 4.5"/>
</svg>`

const ERROR_GLYPH = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M8 4v4.5M8 11.75h.01"/>
</svg>`

type ButtonState = 'idle' | 'loading' | 'success' | 'error'

function createOverlay() {
  const existing = document.querySelector<HTMLElement>(`[${HOST_ATTR}]`)
  if (existing) existing.remove()

  const host = document.createElement('div')
  host.setAttribute(HOST_ATTR, '')
  host.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;pointer-events:none;margin:0;padding:0;'

  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = `
    .mj-sref-btn {
      position: fixed;
      top: 0;
      left: 0;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 36px;
      padding: 5px 10px 5px 6px;
      border-radius: 12px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(24, 24, 27, 0.88);
      color: #f8fafc;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.42);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      cursor: pointer;
      pointer-events: auto;
      opacity: 0;
      transform: scale(0.95);
      transition: opacity 120ms ease, transform 120ms ease, background 120ms ease, border-color 120ms ease;
      font: 600 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      user-select: none;
    }
    .mj-sref-btn[data-visible="true"] {
      opacity: 1;
      transform: scale(1);
    }
    .mj-sref-btn[data-visible="false"] {
      pointer-events: none;
    }
    .mj-sref-btn:hover:not(:disabled) {
      background: rgba(39, 39, 42, 0.96);
      border-color: rgba(255, 255, 255, 0.34);
    }
    .mj-sref-btn:active:not(:disabled) {
      transform: scale(0.96);
    }
    .mj-sref-btn:disabled {
      cursor: wait;
    }
    .mj-sref-btn[data-state="success"] {
      border-color: rgba(52, 211, 153, 0.65);
      color: #6ee7b7;
    }
    .mj-sref-btn[data-state="error"] {
      border-color: rgba(248, 113, 113, 0.65);
      color: #fca5a5;
    }
    .mj-sref-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .mj-sref-glyph {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      height: 14px;
    }
    .mj-sref-spinner {
      width: 13px;
      height: 13px;
      border: 2px solid rgba(255, 255, 255, 0.25);
      border-top-color: #ffffff;
      border-radius: 9999px;
      animation: mj-sref-spin 700ms linear infinite;
    }
    @keyframes mj-sref-spin {
      to { transform: rotate(360deg); }
    }
  `

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'mj-sref-btn'
  button.dataset.visible = 'false'
  button.dataset.state = 'idle'
  button.setAttribute('aria-label', 'Download SREF grid')

  const iconSpan = document.createElement('span')
  iconSpan.className = 'mj-sref-icon'
  iconSpan.innerHTML = BENTO_ICON_SVG

  const glyphSpan = document.createElement('span')
  glyphSpan.className = 'mj-sref-glyph'
  glyphSpan.innerHTML = DOWNLOAD_GLYPH

  button.append(iconSpan, glyphSpan)
  shadow.append(style, button)
  document.documentElement.append(host)

  return { host, button, glyphSpan }
}

function init() {
  const { host, button, glyphSpan } = createOverlay()
  let activeTarget: HoveredStyleTarget | null = null
  let isDownloading = false
  let resetTimer: ReturnType<typeof setTimeout> | undefined
  let pointerRaf: number | undefined
  let lastPointer = { x: -1, y: -1 }

  function setButtonState(state: ButtonState, tooltip: string) {
    button.dataset.state = state
    button.title = tooltip
    button.setAttribute('aria-label', tooltip)
    button.disabled = state === 'loading'
    if (state === 'loading') {
      glyphSpan.innerHTML = '<span class="mj-sref-spinner" aria-hidden="true"></span>'
    } else if (state === 'success') {
      glyphSpan.innerHTML = CHECK_GLYPH
    } else if (state === 'error') {
      glyphSpan.innerHTML = ERROR_GLYPH
    } else {
      glyphSpan.innerHTML = DOWNLOAD_GLYPH
    }
  }

  function hide() {
    activeTarget = null
    button.dataset.visible = 'false'
  }

  function positionButton(target: HoveredStyleTarget) {
    if (!target.element.isConnected) {
      hide()
      return
    }
    const rect = target.element.getBoundingClientRect()
    if (
      rect.width < 48 ||
      rect.height < 48 ||
      rect.bottom < 0 ||
      rect.top > innerHeight ||
      rect.right < 0 ||
      rect.left > innerWidth
    ) {
      hide()
      return
    }

    const buttonWidth = button.offsetWidth || 56
    const buttonHeight = button.offsetHeight || 36
    const inset = 10
    const left = Math.min(
      Math.max(8, rect.right - buttonWidth - inset),
      innerWidth - buttonWidth - 8
    )
    const top = Math.min(Math.max(8, rect.top + inset), innerHeight - buttonHeight - 8)

    button.style.left = `${Math.round(left)}px`
    button.style.top = `${Math.round(top)}px`
    button.dataset.visible = 'true'
  }

  function updateHoverFromPoint(x: number, y: number) {
    const elements = document.elementsFromPoint(x, y)
    if (elements.includes(host)) return

    const target = resolveHoveredStyle(elements, x, y)
    if (!target) {
      if (!isDownloading) hide()
      return
    }

    const changedSref = activeTarget?.style.sref !== target.style.sref
    activeTarget = target
    if (!isDownloading && changedSref) {
      clearTimeout(resetTimer)
      setButtonState('idle', `Download SREF ${target.style.sref}`)
    }
    positionButton(target)
  }

  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.target === host) return
      lastPointer = { x: event.clientX, y: event.clientY }
      if (pointerRaf !== undefined) return
      pointerRaf = requestAnimationFrame(() => {
        pointerRaf = undefined
        updateHoverFromPoint(lastPointer.x, lastPointer.y)
      })
    },
    { passive: true }
  )

  document.addEventListener('pointerleave', () => {
    if (!isDownloading) hide()
  })

  const repositionIfActive = () => {
    if (activeTarget) positionButton(activeTarget)
  }
  window.addEventListener('scroll', repositionIfActive, { passive: true, capture: true })
  window.addEventListener('resize', repositionIfActive, { passive: true })

  // Stop Midjourney's zoom-in or card navigation when clicking the download button.
  for (const eventName of ['pointerdown', 'mousedown'] as const) {
    button.addEventListener(eventName, (event) => {
      event.preventDefault()
      event.stopPropagation()
    })
  }

  button.addEventListener('click', async (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (isDownloading || !activeTarget) return

    const style = activeTarget.style
    isDownloading = true
    clearTimeout(resetTimer)
    setButtonState('loading', `Downloading SREF ${style.sref}…`)

    try {
      const result = (await browser.runtime.sendMessage({
        type: 'download-sref',
        style,
      })) as { message: string } | { error: string }

      if ('error' in result) {
        setButtonState('error', result.error)
        resetTimer = setTimeout(() => {
          if (activeTarget) setButtonState('idle', `Download SREF ${activeTarget.style.sref}`)
        }, 2500)
      } else {
        setButtonState('success', result.message)
        resetTimer = setTimeout(() => {
          if (activeTarget) setButtonState('idle', `Download SREF ${activeTarget.style.sref}`)
        }, 1800)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Chrome could not save the grid.'
      setButtonState('error', message)
      resetTimer = setTimeout(() => {
        if (activeTarget) setButtonState('idle', `Download SREF ${activeTarget.style.sref}`)
      }, 2500)
    } finally {
      isDownloading = false
    }
  })
}

init()
