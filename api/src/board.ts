import { MIN_VOLUME_COVERAGE, SPARK_BUCKET_SECONDS, SPARK_HOURS } from './config'
import { bucketOf } from './edge-cache'
import { readSparklines } from './history'
import { readLatestGaps, type LatestGaps, type TickerGap } from './latest-gaps'
import { TICKER_BY_NAME } from './tickers'
import { readVolumes24h } from './volume'

export interface BoardRow extends TickerGap {
  readonly symbol: string
  /** Average Base pool price per 15 minutes over the last 48 h, oldest first. */
  readonly spark: readonly number[]
}

export interface Board extends Omit<LatestGaps, 'gaps'> {
  /** Share of the last 24 h covered by recorded swap logs. Volume is used only from MIN_VOLUME_COVERAGE (90%). */
  readonly volumeCoverage: number
  readonly rows: readonly BoardRow[]
}

/** ok rows by |gap| (largest first), then paused / no-data rows by ticker. */
function rank(a: BoardRow, b: BoardRow): number {
  if (a.gap !== null && b.gap !== null) return Math.abs(b.gap) - Math.abs(a.gap)
  if (a.gap !== null) return -1
  if (b.gap !== null) return 1
  return a.ticker.localeCompare(b.ticker)
}

export async function buildBoard(db: D1Database, nowMs: number): Promise<Board> {
  const { volumes, coverage } = await readVolumes24h(db, Math.floor(nowMs / 1000))
  const [latest, sparks] = await Promise.all([
    readLatestGaps(db, nowMs, coverage >= MIN_VOLUME_COVERAGE ? volumes : null),
    readSparklines(db, bucketOf(nowMs - SPARK_HOURS * 3_600_000, SPARK_BUCKET_SECONDS), SPARK_BUCKET_SECONDS),
  ])
  const rows = latest.gaps.map(
    (g): BoardRow => ({ ...g, symbol: TICKER_BY_NAME.get(g.ticker)?.symbol ?? g.ticker, spark: sparks.get(g.ticker) ?? [] }),
  )
  return {
    market: latest.market,
    minuteTs: latest.minuteTs,
    snapshotAgeMinutes: latest.snapshotAgeMinutes,
    volumeCoverage: coverage,
    rows: [...rows].sort(rank),
  }
}
