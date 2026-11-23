import { TICKERS } from '@augrin/chain'
import { LIQUIDITY_CACHE_SECONDS, SPARK_BUCKET_SECONDS, SPARK_HOURS } from './config'
import { bucketOf, cached } from './edge-cache'
import { readSparklines } from './history'
import { poolOfTicker, TICKER_BY_NAME } from './tickers'
import { readLatestGaps, type LatestGaps, type TickerGap } from './latest-gaps'
import { fetchLiquidity, type LiquidityMap } from './liquidity'
import type { Liquidity } from './gap'

export interface BoardRow extends TickerGap {
  readonly symbol: string
  readonly volume24hUsd: number | null
  readonly depthUsd: number | null
  /** Average Base pool price per 15 minutes over the last 48 h, oldest first. */
  readonly spark: readonly number[]
}

export interface Board extends Omit<LatestGaps, 'gaps'> {
  readonly liquiditySource: 'geckoterminal' | 'unavailable'
  /** Why liquidity is unavailable (e.g. "GeckoTerminal HTTP 403"); null when it loaded. */
  readonly liquidityError: string | null
  readonly rows: readonly BoardRow[]
}


interface CachedLiquidity {
  readonly pools: LiquidityMap | null
  readonly error: string | null
}

/** Liquidity for all pools, from the edge cache (5 min) or one GeckoTerminal call. Failures are not cached. */
export async function cachedLiquidity(nowMs: number): Promise<CachedLiquidity> {
  const failures: string[] = []
  const entries = await cached(`liquidity:${bucketOf(nowMs, LIQUIDITY_CACHE_SECONDS)}`, LIQUIDITY_CACHE_SECONDS, async () => {
    const result = await fetchLiquidity(TICKERS.map((t) => t.pool))
    if (result.ok) return [...result.pools.entries()]
    failures.push(result.error)
    return null
  })
  return entries ? { pools: new Map(entries), error: null } : { pools: null, error: failures[0] ?? 'unavailable' }
}

/** ok rows by |gap| (largest first), then paused / no-data rows by ticker. */
function rank(a: BoardRow, b: BoardRow): number {
  if (a.gap !== null && b.gap !== null) return Math.abs(b.gap) - Math.abs(a.gap)
  if (a.gap !== null) return -1
  if (b.gap !== null) return 1
  return a.ticker.localeCompare(b.ticker)
}

const rowOf = (gap: TickerGap, liquidity: Liquidity | undefined, spark: readonly number[] | undefined): BoardRow => ({
  ...gap,
  symbol: TICKER_BY_NAME.get(gap.ticker)?.symbol ?? gap.ticker,
  volume24hUsd: liquidity?.volume24hUsd ?? null,
  depthUsd: liquidity?.depthUsd ?? null,
  spark: spark ?? [],
})

export async function buildBoard(db: D1Database, nowMs: number): Promise<Board> {
  const { pools: liquidity, error: liquidityError } = await cachedLiquidity(nowMs)
  const [latest, sparks] = await Promise.all([
    readLatestGaps(db, nowMs, liquidity),
    readSparklines(db, bucketOf(nowMs - SPARK_HOURS * 3_600_000, SPARK_BUCKET_SECONDS), SPARK_BUCKET_SECONDS),
  ])
  const rows = latest.gaps.map((g) => rowOf(g, liquidity?.get(poolOfTicker(g.ticker)), sparks.get(g.ticker)))
  return {
    market: latest.market,
    minuteTs: latest.minuteTs,
    snapshotAgeMinutes: latest.snapshotAgeMinutes,
    liquiditySource: liquidity ? 'geckoterminal' : 'unavailable',
    liquidityError,
    rows: [...rows].sort(rank),
  }
}
