import { BOARD_CACHE_SECONDS, SPARK_BUCKET_SECONDS, SPARK_HOURS } from './config'
import { bucketOf, cached } from './edge-cache'
import { readSparklines } from './history'
import { readLatestGaps, type LatestGaps, type TickerGap } from './latest-gaps'
import { TICKER_BY_NAME } from './tickers'

export interface BoardRow extends TickerGap {
  readonly symbol: string
  /** Average Base pool price per 15 minutes over the last 48 h, oldest first. */
  readonly spark: readonly number[]
}

export interface Board extends Omit<LatestGaps, 'gaps'> {
  readonly rows: readonly BoardRow[]
}

/** ok rows by |gap| (largest first), then paused / no-data rows by ticker. */
function rank(a: BoardRow, b: BoardRow): number {
  if (a.gap !== null && b.gap !== null) return Math.abs(b.gap) - Math.abs(a.gap)
  if (a.gap !== null) return -1
  if (b.gap !== null) return 1
  return a.ticker.localeCompare(b.ticker)
}

/** Sparklines only gain a point every 15 minutes, so they are cached per 15-minute bucket. */
async function cachedSparklines(db: D1Database, nowMs: number): Promise<ReadonlyMap<string, readonly number[]>> {
  const bucket = bucketOf(nowMs, SPARK_BUCKET_SECONDS)
  const entries = await cached(`spark:${bucket}`, SPARK_BUCKET_SECONDS, async () => {
    const sparks = await readSparklines(db, bucketOf(nowMs - SPARK_HOURS * 3_600_000, SPARK_BUCKET_SECONDS), SPARK_BUCKET_SECONDS)
    return [...sparks.entries()]
  })
  return new Map(entries)
}

export async function buildBoard(db: D1Database, nowMs: number): Promise<Board> {
  const [latest, sparks] = await Promise.all([readLatestGaps(db, nowMs), cachedSparklines(db, nowMs)])
  const rows = latest.gaps.map(
    (g): BoardRow => ({ ...g, symbol: TICKER_BY_NAME.get(g.ticker)?.symbol ?? g.ticker, spark: sparks.get(g.ticker) ?? [] }),
  )
  return {
    market: latest.market,
    minuteTs: latest.minuteTs,
    snapshotAgeMinutes: latest.snapshotAgeMinutes,
    rows: [...rows].sort(rank),
  }
}

/** The board for the current minute, from the edge cache or built once. Shared by /api/board and ticker pages. */
export const getBoard = (db: D1Database, nowMs: number): Promise<Board> =>
  cached(`board:${bucketOf(nowMs, 60)}`, BOARD_CACHE_SECONDS, () => buildBoard(db, nowMs))
