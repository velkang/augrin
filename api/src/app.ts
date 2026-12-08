import { Hono } from 'hono'
import { readHealth, readLatestSnapshots } from './snapshots'
import { API_CACHE_SECONDS, HISTORY_MAX_HOURS } from './config'
import { getBoard } from './board'
import { buildTickerPage } from './ticker'
import { explainTicker } from './explain'
import { TICKER_BY_NAME } from './tickers'
import { readRecentRuns } from './run-log'
import { readLatestGaps } from './latest-gaps'
import { cachedTrackRecord } from './calls/track-record'
import { tradeQuoteRoute } from './trade/trade-route'
import { createCardRoute, getCardRoute } from './cards/card-route'
import { settleArgsRoute } from './calls/settle-route'

export const api = new Hono<{ Bindings: Env }>().basePath('/api')

api.use(async (c, next) => {
  await next()
  if (c.res.status === 200 && !c.res.headers.has('cache-control')) {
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

/** Not edge-cached: "pending" must turn into "ready". Reads a few D1 rows; generation is claimed in D1 (one per window). */
api.get('/tickers/:ticker/explanation', async (c) => {
  const config = TICKER_BY_NAME.get(c.req.param('ticker').toUpperCase())
  if (!config) return c.json({ success: false, error: 'Unknown ticker' }, 404)
  const view = await explainTicker(c.env, config.ticker, Date.now(), (p) => c.executionCtx.waitUntil(p))
  return c.json({ success: true, data: view })
})

/** Every call in CallLog (indexed), with Augrin's hit rate under its published rule. */
/** What anyone needs to settle a call themselves (CallLog.resolve arguments). */
api.get('/calls/:id/settle', settleArgsRoute)

api.get('/calls', async (c) => c.json({ success: true, data: await cachedTrackRecord(c.env.DB, Date.now()) }))

/** A 0x swap quote with Augrin's fee, Builder Code, price-impact limit, token-policy checks and US block. */
api.get('/trade/quote', tradeQuoteRoute)

/** Share cards: make one for this moment, then fetch its frozen data or its image. */
api.post('/cards', createCardRoute)
api.get('/cards/:name', getCardRoute)

api.get('/runs', async (c) => c.json({ success: true, data: await readRecentRuns(c.env.DB) }))

api.notFound((c) => c.json({ success: false, error: 'Not found' }, 404))

api.onError((error, c) => {
  console.error('API error:', error)
  return c.json({ success: false, error: 'Internal error' }, 500)
})
