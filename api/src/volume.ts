import { BLOCKS_PER_SECOND } from './config'
import { poolOfTicker } from './tickers'

/** pool address (lower case) → USDC swapped in the last 24 h. */
export type VolumeMap = ReadonlyMap<string, number>

export interface Volumes24h {
  readonly volumes: VolumeMap
  /** Share of the last 24 h of blocks whose swap logs were read (0–1). */
  readonly coverage: number
}

const DAY_SECONDS = 86_400
const DAY_BLOCKS = DAY_SECONDS * BLOCKS_PER_SECOND

interface VolumeRow {
  readonly ticker: string
  readonly volume: number | null
  readonly blocks: number | null
}

/** 24 h volume per pool from the recorded per-minute swap volumes. */
export async function readVolumes24h(db: D1Database, nowS: number): Promise<Volumes24h> {
  const { results } = await db
    .prepare(
      `SELECT ticker, SUM(swap_volume_usd) AS volume, SUM(swap_blocks) AS blocks FROM snapshots
       WHERE minute_ts > ?1 AND swap_blocks IS NOT NULL GROUP BY ticker`,
    )
    .bind(nowS - DAY_SECONDS)
    .all<VolumeRow>()
  const covered = Math.max(0, ...results.map((r) => r.blocks ?? 0))
  return {
    volumes: new Map(results.map((r) => [poolOfTicker(r.ticker), r.volume ?? 0])),
    coverage: Math.min(1, covered / DAY_BLOCKS),
  }
}
