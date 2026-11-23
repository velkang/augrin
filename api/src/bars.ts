/** 15-minute rollups (`bars_15m`), rebuilt from `snapshots` so reads stay small (D1 bills rows scanned). */

export const BAR_SECONDS = 900

const REFRESH_SQL = `WITH g AS (
  SELECT ticker, ?1 AS bucket_ts, SUM(pool_price) AS pool_sum, COUNT(pool_price) AS pool_n, MAX(minute_ts) AS minute_last,
         SUM(swap_volume_usd) AS volume_usd, SUM(swap_blocks) AS volume_blocks
  FROM snapshots WHERE minute_ts >= ?1 AND minute_ts < ?1 + ${BAR_SECONDS} GROUP BY ticker
)
INSERT OR REPLACE INTO bars_15m (ticker, bucket_ts, pool_sum, pool_n, feed_last, minute_last, volume_usd, volume_blocks)
SELECT g.ticker, g.bucket_ts, g.pool_sum, g.pool_n, s.cl_price, g.minute_last, g.volume_usd, g.volume_blocks
FROM g JOIN snapshots s ON s.ticker = g.ticker AND s.minute_ts = g.minute_last`

export const barOf = (minuteTs: number): number => Math.floor(minuteTs / BAR_SECONDS) * BAR_SECONDS

/**
 * Rebuilds the bar holding `minuteTs` for every ticker from that bucket's snapshots (≤ 15 rows per ticker).
 * Rebuilding (not adding) keeps it right if a minute is retried or recorded late.
 */
export async function refreshBar(db: D1Database, minuteTs: number): Promise<void> {
  await db.prepare(REFRESH_SQL).bind(barOf(minuteTs)).run()
}
