import puppeteer from '@cloudflare/puppeteer'
import { CARD_HEIGHT, CARD_RENDER_TIMEOUT_MS, CARD_WIDTH, SITE_URL } from '../config'

/**
 * Screenshots the card page (the site's own /card/<id>, which draws the frozen data in the brief's style) with
 * Browser Run. One browser per card; the id is validated before it gets here, so the URL is always ours.
 */
export async function screenshotCard(browserBinding: Fetcher, id: string): Promise<Uint8Array> {
  const browser = await puppeteer.launch(browserBinding)
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: CARD_WIDTH, height: CARD_HEIGHT, deviceScaleFactor: 1 })
    await page.goto(`${SITE_URL}/card/${id}`, { waitUntil: 'networkidle0', timeout: CARD_RENDER_TIMEOUT_MS })
    await page.waitForSelector('[data-card-ready]', { timeout: CARD_RENDER_TIMEOUT_MS })
    const image = await page.screenshot({ type: 'png' })
    return new Uint8Array(image)
  } finally {
    await browser.close()
  }
}
