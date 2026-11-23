/** Price history from the recorded snapshots, averaged into time buckets (pool and feed prices). */

export interface HistoryPoint {
  /** Bucket start, unix seconds. */
  readonly t: number
  readonly pool: number | null
  readonly feed: number | null
}

interface SparkRow {
  readonly ticker: string
  readonly p: number
}

/** ticker → average pool price per bucket since `sinceTs`, oldest first. Buckets with no price are skipped. */
export async function readSparklines(
  db: D1Database,
  sinceTs: number,
  bucketSeconds: number,
): Promise<ReadonlyMap<string, readonly number[]>> {
  const { results } = await db
    .prepare(
      `SELECT ticker, (minute_ts / CAST(?2 AS INTEGER)) * CAST(?2 AS INTEGER) AS t, AVG(pool_price) AS p FROM snapshots
       WHERE minute_ts >= ?1 AND pool_price IS NOT NULL GROUP BY ticker, t ORDER BY ticker, t`,
    )
    .bind(sinceTs, bucketSeconds)
    .all<SparkRow>()
  const tickers = [...new Set(results.map((r) => r.ticker))]
  return new Map(tickers.map((t) => [t, results.filter((r) => r.ticker === t).map((r) => r.p)]))
}

export async function readTickerHistory(
  db: D1Database,
  ticker: string,
  sinceTs: number,
  bucketSeconds: number,
): Promise<readonly HistoryPoint[]> {
  const { results } = await db
    .prepare(
      `SELECT (minute_ts / CAST(?3 AS INTEGER)) * CAST(?3 AS INTEGER) AS t, AVG(pool_price) AS pool, AVG(cl_price) AS feed FROM snapshots
       WHERE ticker = ?1 AND minute_ts >= ?2 GROUP BY t ORDER BY t`,
    )
    .bind(ticker, sinceTs, bucketSeconds)
    .all<HistoryPoint>()
  return results
}
