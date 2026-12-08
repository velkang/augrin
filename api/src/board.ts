import { BAR_CACHE_SECONDS, BOARD_CACHE_SECONDS, MIN_VOLUME_COVERAGE, SPARK_BUCKET_SECONDS, SPARK_HOURS } from './config'
import { bucketOf, cached } from './edge-cache'
import { readSparklines } from './history'
import { readLatestGaps, type LatestGaps, type TickerGap } from './latest-gaps'
import { poolOfTicker, TICKER_BY_NAME } from './tickers'
import { readVolumes24h, type Volumes24h } from './volume'
import { nextCallMs, nextSettleMs } from './calendar'

export interface BoardRow extends TickerGap {
  readonly symbol: string
  /** USDC swapped in the pool over the last 24 h (HyperSync swap logs); null until they cover 90% of the day. Display only. */
  readonly volume24hUsd: number | null
  /** Average Base pool price per 15 minutes over the last 48 h, oldest first. */
  readonly spark: readonly number[]
}

export interface Board extends Omit<LatestGaps, 'gaps'> {
  /** Share of the last 24 h covered by recorded swap logs (0–1). */
  readonly volumeCoverage: number
  /** When Augrin's next calls go in (Sunday 19:30 ET). */
  readonly nextCallMs: number
  /** When those calls settle: the first open after them. */
  readonly nextSettleMs: number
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
    const sparks = await readSparklines(db, bucketOf(nowMs - SPARK_HOURS * 3_600_000, SPARK_BUCKET_SECONDS))
    return [...sparks.entries()]
  })
  return new Map(entries)
}

/** 24 h volume, cached per 15-minute bar. */
async function cachedVolumes(db: D1Database, nowMs: number): Promise<Volumes24h> {
  const cachedValue = await cached(`volumes:${bucketOf(nowMs, BAR_CACHE_SECONDS)}`, BAR_CACHE_SECONDS, async () => {
    const { volumes, coverage } = await readVolumes24h(db, Math.floor(nowMs / 1000))
    return { entries: [...volumes.entries()], coverage }
  })
  return { volumes: new Map(cachedValue.entries), coverage: cachedValue.coverage }
}

export async function buildBoard(db: D1Database, nowMs: number): Promise<Board> {
  const [latest, sparks, { volumes, coverage }] = await Promise.all([
    readLatestGaps(db, nowMs),
    cachedSparklines(db, nowMs),
    cachedVolumes(db, nowMs),
  ])
  const shownVolumes = coverage >= MIN_VOLUME_COVERAGE ? volumes : null
  const rows = latest.gaps.map(
    (g): BoardRow => ({
      ...g,
      symbol: TICKER_BY_NAME.get(g.ticker)?.symbol ?? g.ticker,
      volume24hUsd: shownVolumes?.get(poolOfTicker(g.ticker)) ?? null,
      spark: sparks.get(g.ticker) ?? [],
    }),
  )
  return {
    market: latest.market,
    nextCallMs: nextCallMs(nowMs),
    nextSettleMs: nextSettleMs(nowMs),
    minuteTs: latest.minuteTs,
    snapshotAgeMinutes: latest.snapshotAgeMinutes,
    volumeCoverage: coverage,
    rows: [...rows].sort(rank),
  }
}

/** The board for the current minute, from the edge cache or built once. Shared by /api/board and ticker pages. */
export const getBoard = (db: D1Database, nowMs: number): Promise<Board> =>
  cached(`board:${bucketOf(nowMs, 60)}`, BOARD_CACHE_SECONDS, () => buildBoard(db, nowMs))
