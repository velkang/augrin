import type { MarketStatus } from '../calendar'
import { PRE_OPEN_READ_MINUTES } from '../config'

export interface PreOpenRead {
  /** Unix seconds of the 9:00 ET snapshot. */
  readonly minuteTs: number
  readonly poolPrice: number
  readonly feedPrice: number
  readonly gap: number
  /** Always shown with the read: it is not a call and is not counted. */
  readonly label: 'Pre-open read · includes pre-market trading · not a call'
}

/** 9:00 ET of today's session, once it has passed (pre-open or open), else null. */
export function preOpenMinuteOf(market: MarketStatus, nowMs: number): number | null {
  const openMs = market.open ? market.sessionOpenMs : market.phase === 'pre-open' ? market.nextOpenMs : null
  if (openMs === null) return null
  const readMs = openMs - PRE_OPEN_READ_MINUTES * 60_000
  return nowMs >= readMs ? readMs / 1000 : null
}

/** The gap at 9:00 ET from that minute's snapshot (one primary-key row), or null. */
export async function readPreOpen(db: D1Database, ticker: string, market: MarketStatus, nowMs: number): Promise<PreOpenRead | null> {
  const minuteTs = preOpenMinuteOf(market, nowMs)
  if (minuteTs === null) return null
  const row = await db
    .prepare('SELECT pool_price, cl_price FROM snapshots WHERE ticker = ? AND minute_ts = ?')
    .bind(ticker, minuteTs)
    .first<{ pool_price: number | null; cl_price: number | null }>()
  if (!row?.pool_price || !row.cl_price) return null
  return { minuteTs, poolPrice: row.pool_price, feedPrice: row.cl_price, gap: row.pool_price / row.cl_price - 1, label: 'Pre-open read · includes pre-market trading · not a call' }
}
