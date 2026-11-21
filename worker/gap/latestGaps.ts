import { computeGap, type GapResult } from './gap'
import { marketStatus, type MarketStatus } from '../market/calendar'
import { readLatestSnapshots } from '../snapshots/repo'

interface SnapshotDbRow {
  readonly minute_ts: number
  readonly ticker: string
  readonly pool_price: number | null
  readonly cl_price: number | null
  readonly cl_updated_at: number | null
  readonly multiplier: number | null
  readonly paused: number | null
}

export interface TickerGap extends GapResult {
  readonly ticker: string
  readonly poolPrice: number | null
  readonly feedPrice: number | null
  readonly multiplier: number | null
}

export interface LatestGaps {
  readonly market: MarketStatus
  readonly minuteTs: number | null
  readonly gaps: readonly TickerGap[]
}

function gapOf(row: SnapshotDbRow, nowMs: number, market: MarketStatus): TickerGap {
  const result = computeGap({
    poolPrice: row.pool_price,
    feedPrice: row.cl_price,
    feedUpdatedAt: row.cl_updated_at,
    paused: row.paused === null ? null : row.paused === 1,
    liquidity: null,
    nowMs,
    market,
  })
  return { ...result, ticker: row.ticker, poolPrice: row.pool_price, feedPrice: row.cl_price, multiplier: row.multiplier }
}

/** Gap per ticker from the latest recorded minute. Liquidity is unknown until volume/depth are wired in. */
export async function readLatestGaps(db: D1Database, nowMs: number): Promise<LatestGaps> {
  const market = marketStatus(nowMs)
  const rows = (await readLatestSnapshots(db)) as unknown as readonly SnapshotDbRow[]
  return { market, minuteTs: rows[0]?.minute_ts ?? null, gaps: rows.map((r) => gapOf(r, nowMs, market)) }
}
