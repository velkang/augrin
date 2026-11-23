import { computeGap, type GapResult } from './gap'
import { marketStatus, type MarketStatus } from './calendar'
import { readLatestSnapshots } from './snapshots'
import { MAX_SNAPSHOT_AGE_MINUTES } from './config'
import { poolOfTicker } from './tickers'
import type { VolumeMap } from './volume'

interface SnapshotDbRow {
  readonly minute_ts: number
  readonly ticker: string
  readonly pool_price: number | null
  readonly cl_price: number | null
  readonly cl_updated_at: number | null
  readonly multiplier: number | null
  readonly paused: number | null
  readonly depth_usd: number | null
}

export interface TickerGap extends GapResult {
  readonly ticker: string
  readonly poolPrice: number | null
  readonly feedPrice: number | null
  readonly multiplier: number | null
  /** Pool depth read onchain in the same snapshot (USDC + stock value held by the pool). */
  readonly depthUsd: number | null
  readonly volume24hUsd: number | null
}

export interface LatestGaps {
  readonly market: MarketStatus
  readonly minuteTs: number | null
  readonly snapshotAgeMinutes: number | null
  readonly gaps: readonly TickerGap[]
}

function gapOf(row: SnapshotDbRow, nowMs: number, market: MarketStatus, staleNote: string | null, volumes: VolumeMap | null): TickerGap {
  const volume24hUsd = volumes?.get(poolOfTicker(row.ticker)) ?? null
  const depthUsd = row.depth_usd
  const result = computeGap({
    poolPrice: staleNote ? null : row.pool_price,
    feedPrice: row.cl_price,
    feedUpdatedAt: row.cl_updated_at,
    paused: staleNote || row.paused === null ? null : row.paused === 1,
    liquidity: depthUsd === null || volume24hUsd === null ? null : { depthUsd, volume24hUsd },
    nowMs,
    market,
  })
  const withNote = staleNote ? { ...result, note: staleNote } : result
  return { ...withNote, ticker: row.ticker, poolPrice: row.pool_price, feedPrice: row.cl_price, multiplier: row.multiplier, depthUsd, volume24hUsd }
}

/** Gap per ticker from the latest recorded minute; no-data if that minute is stale. Without volume, liquidity is "unknown". */
export async function readLatestGaps(db: D1Database, nowMs: number, volumes: VolumeMap | null = null): Promise<LatestGaps> {
  const market = marketStatus(nowMs)
  const rows = (await readLatestSnapshots(db)) as unknown as readonly SnapshotDbRow[]
  const minuteTs = rows[0]?.minute_ts ?? null
  const ageMinutes = minuteTs === null ? null : Math.floor((nowMs / 1000 - minuteTs) / 60)
  const staleNote = ageMinutes !== null && ageMinutes > MAX_SNAPSHOT_AGE_MINUTES ? `last snapshot is ${ageMinutes} min old` : null
  return { market, minuteTs, snapshotAgeMinutes: ageMinutes, gaps: rows.map((r) => gapOf(r, nowMs, market, staleNote, volumes)) }
}
