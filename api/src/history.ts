/** Price history for charts and sparklines, read from the 15-minute bars (not the minute snapshots). */
import { TICKER_SQL_LIST } from './tickers'

export interface HistoryPoint {
  /** Bar start, unix seconds. */
  readonly t: number
  /** Average Base pool price over the bar. */
  readonly pool: number | null
  /** Oracle price at the bar's last recorded minute. */
  readonly feed: number | null
}

interface SparkRow {
  readonly ticker: string
  readonly p: number
}

/** ticker → average pool price per 15-minute bar since `sinceTs`, oldest first. */
export async function readSparklines(db: D1Database, sinceTs: number): Promise<ReadonlyMap<string, readonly number[]>> {
  const { results } = await db
    .prepare(
      `SELECT ticker, pool_sum / pool_n AS p FROM bars_15m
       WHERE ticker IN (${TICKER_SQL_LIST}) AND bucket_ts >= ?1 AND pool_n > 0 ORDER BY ticker, bucket_ts`,
    )
    .bind(sinceTs)
    .all<SparkRow>()
  const tickers = [...new Set(results.map((r) => r.ticker))]
  return new Map(tickers.map((t) => [t, results.filter((r) => r.ticker === t).map((r) => r.p)]))
}

export async function readTickerHistory(db: D1Database, ticker: string, sinceTs: number): Promise<readonly HistoryPoint[]> {
  const { results } = await db
    .prepare(
      `SELECT bucket_ts AS t, CASE WHEN pool_n > 0 THEN pool_sum / pool_n END AS pool, feed_last AS feed
       FROM bars_15m WHERE ticker = ?1 AND bucket_ts >= ?2 ORDER BY bucket_ts`,
    )
    .bind(ticker, sinceTs)
    .all<HistoryPoint>()
  return results
}
