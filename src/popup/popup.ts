import browser from 'webextension-polyfill'

const button = document.querySelector<HTMLButtonElement>('#download')!
const status = document.querySelector<HTMLParagraphElement>('#status')!

button.addEventListener('click', async () => {
  button.disabled = true
  status.textContent = 'Preparing the PNG…'
  try {
    const result = (await browser.runtime.sendMessage('download-sref')) as
      | { message: string }
      | { error: string }
    status.textContent = 'error' in result ? result.error : result.message
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Chrome could not save the grid.'
  } finally {
    button.disabled = false
  }
})
