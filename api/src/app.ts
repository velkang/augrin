import { Hono } from 'hono'
import { readHealth, readLatestSnapshots } from './snapshots'
import { API_CACHE_SECONDS, HISTORY_MAX_HOURS } from './config'
import { getBoard } from './board'
import { buildTickerPage } from './ticker'
import { explainTicker } from './explain'
import { TICKER_BY_NAME } from './tickers'
import { bucketOf, cached } from './edge-cache'
import { readRecentRuns } from './run-log'
import { readLatestGaps } from './latest-gaps'

export const api = new Hono<{ Bindings: Env }>().basePath('/api')

api.use(async (c, next) => {
  await next()
  if (c.res.status === 200) {
    c.header('cache-control', `public, max-age=${API_CACHE_SECONDS}`)
  }
})

api.get('/health', async (c) => c.json({ success: true, data: await readHealth(c.env.DB) }))

api.get('/snapshots/latest', async (c) => c.json({ success: true, data: await readLatestSnapshots(c.env.DB) }))

api.get('/gaps', async (c) => c.json({ success: true, data: await readLatestGaps(c.env.DB, Date.now()) }))

api.get('/board', async (c) => {
  return c.json({ success: true, data: await getBoard(c.env.DB, Date.now()) })
})

const HOURS_ERROR = `hours must be a whole number from 1 to ${HISTORY_MAX_HOURS}`

/** null = not given; undefined = invalid. */
function parseHours(raw: string | undefined): number | null | undefined {
  if (raw === undefined) return null
  if (!/^\d{1,3}$/.test(raw)) return undefined
  const hours = Number(raw)
  return hours >= 1 && hours <= HISTORY_MAX_HOURS ? hours : undefined
}

api.get('/tickers/:ticker', async (c) => {
  const hours = parseHours(c.req.query('hours'))
  if (hours === undefined) return c.json({ success: false, error: HOURS_ERROR }, 400)
  const page = await buildTickerPage(c.env, c.req.param('ticker'), Date.now(), hours)
  if (!page) return c.json({ success: false, error: 'Unknown ticker' }, 404)
  return c.json({ success: true, data: page })
})

/** Cached per ticker and minute, so a burst of viewers triggers at most one generation. */
api.get('/tickers/:ticker/explanation', async (c) => {
  const config = TICKER_BY_NAME.get(c.req.param('ticker').toUpperCase())
  if (!config) return c.json({ success: false, error: 'Unknown ticker' }, 404)
  const nowMs = Date.now()
  const view = await cached(`explain:${config.ticker}:${bucketOf(nowMs, 60)}`, 60, () => explainTicker(c.env, config.ticker, nowMs))
  return c.json({ success: true, data: view })
})

api.get('/runs', async (c) => c.json({ success: true, data: await readRecentRuns(c.env.DB) }))

api.notFound((c) => c.json({ success: false, error: 'Not found' }, 404))

api.onError((error, c) => {
  console.error('API error:', error)
  return c.json({ success: false, error: 'Internal error' }, 500)
})
