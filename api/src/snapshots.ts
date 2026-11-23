import type { SnapshotRow } from './snapshot-rows'

const INSERT_SQL = `INSERT OR IGNORE INTO snapshots
  (minute_ts, ticker, block_number, block_timestamp, sqrt_price_x96, tick, pool_price,
   cl_round_id, cl_answer, cl_price, cl_updated_at, multiplier_wad, multiplier, paused,
   quote_balance, stock_balance, depth_usd, swap_volume_usd, swap_count, swap_blocks)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`

/** Insert-only: a repeated (ticker, minute) is ignored, never updated. Returns rows written. */
export async function insertSnapshots(db: D1Database, rows: readonly SnapshotRow[]): Promise<number> {
  if (rows.length === 0) return 0
  const stmt = db.prepare(INSERT_SQL)
  const results = await db.batch(
    rows.map((r) =>
      stmt.bind(
        r.minuteTs, r.ticker, r.blockNumber, r.blockTimestamp, r.sqrtPriceX96, r.tick, r.poolPrice,
        r.clRoundId, r.clAnswer, r.clPrice, r.clUpdatedAt, r.multiplierWad, r.multiplier, r.paused,
        r.quoteBalance, r.stockBalance, r.depthUsd, r.swapVolumeUsd, r.swapCount, r.swapBlocks,
      ),
    ),
  )
  return results.reduce((sum, res) => sum + (res.meta.changes ?? 0), 0)
}

export interface RecorderHealth {
  readonly latestMinuteTs: number | null
  readonly rowsAtLatest: number
  readonly rowsLastHour: number
}

export async function readHealth(db: D1Database): Promise<RecorderHealth> {
  const latest = await db.prepare('SELECT MAX(minute_ts) AS m FROM snapshots').first<{ m: number | null }>()
  const m = latest?.m ?? null
  if (m === null) return { latestMinuteTs: null, rowsAtLatest: 0, rowsLastHour: 0 }
  const counts = await db
    .prepare('SELECT SUM(minute_ts = ?1) AS at_latest, COUNT(*) AS last_hour FROM snapshots WHERE minute_ts > ?1 - 3600')
    .bind(m)
    .first<{ at_latest: number; last_hour: number }>()
  return { latestMinuteTs: m, rowsAtLatest: counts?.at_latest ?? 0, rowsLastHour: counts?.last_hour ?? 0 }
}

export async function readLatestSnapshots(db: D1Database): Promise<readonly Record<string, unknown>[]> {
  const { results } = await db
    .prepare('SELECT * FROM snapshots WHERE minute_ts = (SELECT MAX(minute_ts) FROM snapshots) ORDER BY ticker')
    .all()
  return results
}
