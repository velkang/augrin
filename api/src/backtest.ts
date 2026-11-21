export interface BacktestSummary {
  readonly dataset: string
  readonly calls: number
  readonly hits: number
  readonly weekends: number
  readonly longWeekendCalls: number
  readonly longWeekendHits: number
}

const HIT = '((gap > 0 AND actual > 0) OR (gap < 0 AND actual < 0))'

const SUMMARY_SQL = `SELECT dataset,
    COUNT(*) AS calls,
    SUM(${HIT}) AS hits,
    COUNT(DISTINCT weekend) AS weekends,
    SUM(long_weekend) AS longWeekendCalls,
    SUM(long_weekend AND ${HIT}) AS longWeekendHits
  FROM backtest_rows
  WHERE is_index = 0 AND ABS(gap) >= ?
  GROUP BY dataset ORDER BY dataset`

/** Direction hit rate of single-stock weekend gaps at |gap| ≥ threshold (the "How accurate is this?" numbers). */
export async function readBacktestSummary(db: D1Database, threshold: number): Promise<readonly BacktestSummary[]> {
  if (!(threshold >= 0 && threshold < 1)) throw new Error('threshold must be between 0 and 1')
  const { results } = await db.prepare(SUMMARY_SQL).bind(threshold).all<BacktestSummary>()
  return results
}
