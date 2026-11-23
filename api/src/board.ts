import { TICKERS } from '@augrin/chain'
import { SPARK_BUCKET_SECONDS, SPARK_HOURS, VOLUME_CACHE_SECONDS } from './config'
import { bucketOf, cached } from './edge-cache'
import { readSparklines } from './history'
import { readLatestGaps, type LatestGaps, type TickerGap } from './latest-gaps'
import { TICKER_BY_NAME } from './tickers'
import { fetchVolumes, type VolumeMap } from './volume'

export interface BoardRow extends TickerGap {
  readonly symbol: string
  /** Average Base pool price per 15 minutes over the last 48 h, oldest first. */
  readonly spark: readonly number[]
}

export interface Board extends Omit<LatestGaps, 'gaps'> {
  readonly volumeSource: 'dexscreener' | 'geckoterminal' | 'unavailable'
  /** Why volume is unavailable (e.g. "DexScreener HTTP 429; GeckoTerminal HTTP 429"); null when it loaded. */
  readonly volumeError: string | null
  readonly rows: readonly BoardRow[]
}

interface CachedVolumes {
  readonly source: Board['volumeSource']
  readonly entries: readonly (readonly [string, number])[]
}

/** 24 h volume for all pools, from the edge cache (5 min) or one upstream call. Failures are not cached. */
async function cachedVolumes(nowMs: number): Promise<{ volumes: VolumeMap | null; source: Board['volumeSource']; error: string | null }> {
  const failures: string[] = []
  const hit = await cached<CachedVolumes | null>(`volumes:${bucketOf(nowMs, VOLUME_CACHE_SECONDS)}`, VOLUME_CACHE_SECONDS, async () => {
    const result = await fetchVolumes(TICKERS.map((t) => t.pool))
    if (result.ok) return { source: result.source, entries: [...result.volumes.entries()] }
    failures.push(result.error)
    return null
  })
  return hit
    ? { volumes: new Map(hit.entries), source: hit.source, error: null }
    : { volumes: null, source: 'unavailable', error: failures[0] ?? 'unavailable' }
}

/** ok rows by |gap| (largest first), then paused / no-data rows by ticker. */
function rank(a: BoardRow, b: BoardRow): number {
  if (a.gap !== null && b.gap !== null) return Math.abs(b.gap) - Math.abs(a.gap)
  if (a.gap !== null) return -1
  if (b.gap !== null) return 1
  return a.ticker.localeCompare(b.ticker)
}

export async function buildBoard(db: D1Database, nowMs: number): Promise<Board> {
  const { volumes, source, error } = await cachedVolumes(nowMs)
  const [latest, sparks] = await Promise.all([
    readLatestGaps(db, nowMs, volumes),
    readSparklines(db, bucketOf(nowMs - SPARK_HOURS * 3_600_000, SPARK_BUCKET_SECONDS), SPARK_BUCKET_SECONDS),
  ])
  const rows = latest.gaps.map(
    (g): BoardRow => ({ ...g, symbol: TICKER_BY_NAME.get(g.ticker)?.symbol ?? g.ticker, spark: sparks.get(g.ticker) ?? [] }),
  )
  return {
    market: latest.market,
    minuteTs: latest.minuteTs,
    snapshotAgeMinutes: latest.snapshotAgeMinutes,
    volumeSource: source,
    volumeError: error,
    rows: [...rows].sort(rank),
  }
}
