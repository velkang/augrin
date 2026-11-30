import puppeteer, { type Browser } from '@cloudflare/puppeteer'
import { CARD_BROWSER_KEEP_ALIVE_MS, CARD_HEIGHT, CARD_RENDER_RETRY_MS, CARD_RENDER_TIMEOUT_MS, CARD_WIDTH, SITE_URL } from '../config'
import { withRetry } from './retry'

/**
 * A browser to draw with. The free plan allows only a few browsers at once and a few new ones a minute, so join an
 * idle session (one no other Worker is connected to) before launching a new one, kept alive for the next card.
 */
async function openBrowser(binding: Fetcher): Promise<Browser> {
  const sessions = await puppeteer.sessions(binding).catch(() => [])
  const idle = sessions.find((s) => !s.connectionId)
  if (idle) {
    try {
      return await puppeteer.connect(binding, idle.sessionId)
    } catch {
      // Taken by another render in the meantime: launch our own.
    }
  }
  return puppeteer.launch(binding, { keep_alive: CARD_BROWSER_KEEP_ALIVE_MS })
}

async function screenshotOnce(binding: Fetcher, id: string): Promise<Uint8Array> {
  const browser = await openBrowser(binding)
  try {
    const page = await browser.newPage()
    try {
      await page.setViewport({ width: CARD_WIDTH, height: CARD_HEIGHT, deviceScaleFactor: 1 })
      await page.goto(`${SITE_URL}/card/${id}`, { waitUntil: 'networkidle0', timeout: CARD_RENDER_TIMEOUT_MS })
      await page.waitForSelector('[data-card-ready]', { timeout: CARD_RENDER_TIMEOUT_MS })
      return new Uint8Array(await page.screenshot({ type: 'png' }))
    } finally {
      await page.close().catch(() => undefined)
    }
  } finally {
    // Leave the browser running for the next card (it closes itself after keep_alive).
    await browser.disconnect().catch(() => undefined)
  }
}

/**
 * Screenshots the card page (the site's own /card/<id>, which draws the frozen data in the brief's style) with
 * Browser Run, retrying when the browser limit is reached. The id is validated before it gets here, so the URL is
 * always ours.
 */
export const screenshotCard = (binding: Fetcher, id: string): Promise<Uint8Array> =>
  withRetry(() => screenshotOnce(binding, id), CARD_RENDER_RETRY_MS)
