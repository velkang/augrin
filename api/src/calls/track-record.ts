import { CALL_LOG, KEEPER_ADDRESS } from '@augrin/chain'
import { CALL_THRESHOLD, CALLS_CACHE_SECONDS } from '../config'
import { bucketOf, cached } from '../edge-cache'
import type { Direction } from './call-rule'
import type { Outcome } from './call-log-abi'

export interface CallView {
  readonly callId: number
  readonly ticker: string
  readonly direction: Direction
  readonly outcome: Outcome
  readonly author: string
  /** Made by Augrin's keeper. */
  readonly isAugrin: boolean
  /** Augrin's call that meets the published rule (|gap at commit| ≥ 1%): counted in the hit rate. */
  readonly counted: boolean
  /** From the stored reason (long weekend); null when no reason text is stored (calls by others). */
  readonly lowConfidence: boolean | null
  readonly committedAt: number
  readonly resolveAfter: number
  readonly gapAtCommit: number
  readonly refPrice: number
  readonly refUpdatedAt: number
  readonly resolvedPrice: number | null
  readonly resolvedUpdatedAt: number | null
  readonly resolver: string | null
  readonly commitTx: string
  readonly resolveTx: string | null
  readonly reasonHash: string
  readonly reason: string | null
}

export interface Tally {
  readonly hit: number
  readonly miss: number
  readonly flat: number
  readonly void: number
  readonly pending: number
  /** hit / (hit + miss + flat); null before anything settles. */
  readonly hitRate: number | null
}

export interface TrackRecord {
  readonly callLog: string
  readonly keeper: string | null
  readonly augrin: Tally
  readonly calls: readonly CallView[]
}

interface Row {
  call_id: number; author: string; ticker: string; direction: Direction; committed_at: number; resolve_after: number
  ref_price: number; ref_updated_at: number; gap_at_commit: number; reason_hash: string; outcome: Outcome
  resolved_price: number | null; resolved_updated_at: number | null; resolver: string | null
  commit_tx: string; resolve_tx: string | null; body: string | null
}

function lowConfidenceOf(body: string | null): boolean | null {
  if (body === null) return null
  try {
    const parsed = JSON.parse(body) as { lowConfidence?: unknown }
    return typeof parsed.lowConfidence === 'boolean' ? parsed.lowConfidence : null
  } catch {
    return null
  }
}

const toView = (keeper: string | null) => (r: Row): CallView => {
  const isAugrin = keeper !== null && r.author === keeper
  return {
    callId: r.call_id, ticker: r.ticker, direction: r.direction, outcome: r.outcome, author: r.author, isAugrin,
    counted: isAugrin && Math.abs(r.gap_at_commit) >= CALL_THRESHOLD, lowConfidence: lowConfidenceOf(r.body),
    committedAt: r.committed_at, resolveAfter: r.resolve_after, gapAtCommit: r.gap_at_commit, refPrice: r.ref_price,
    refUpdatedAt: r.ref_updated_at, resolvedPrice: r.resolved_price, resolvedUpdatedAt: r.resolved_updated_at, resolver: r.resolver,
    commitTx: r.commit_tx, resolveTx: r.resolve_tx, reasonHash: r.reason_hash, reason: r.body,
  }
}

export function tally(calls: readonly CallView[]): Tally {
  const count = (o: Outcome) => calls.filter((c) => c.outcome === o).length
  const [hit, miss, flat] = [count('hit'), count('miss'), count('flat')]
  const settled = hit + miss + flat
  return { hit, miss, flat, void: count('void'), pending: count('pending'), hitRate: settled === 0 ? null : hit / settled }
}

/** Every call (about ten a week, so the whole table) with its reason text, newest first. */
export async function readTrackRecord(db: D1Database, keeper: string | null = KEEPER_ADDRESS?.toLowerCase() ?? null): Promise<TrackRecord> {
  const { results } = await db
    .prepare(`${TRACK_SQL} ORDER BY c.call_id DESC`)
    .all<Row>()
  const calls = results.map(toView(keeper))
  return { callLog: CALL_LOG, keeper, augrin: tally(calls.filter((c) => c.counted)), calls }
}

const TRACK_SQL = 'SELECT c.*, r.body FROM calls c LEFT JOIN call_reasons r ON r.reason_hash = c.reason_hash'

/** Augrin's latest call on one ticker, with its reason (index calls_ticker; one row). null without a keeper address. */
export async function readTickerCall(db: D1Database, ticker: string, keeper: string | null = KEEPER_ADDRESS?.toLowerCase() ?? null): Promise<CallView | null> {
  if (keeper === null) return null
  const row = await db.prepare(`${TRACK_SQL} WHERE c.ticker = ? AND c.author = ? ORDER BY c.call_id DESC LIMIT 1`).bind(ticker, keeper).first<Row>()
  return row ? toView(keeper)(row) : null
}

/** The track record, cached on the edge for CALLS_CACHE_SECONDS (one D1 read a minute at most). */
export const cachedTrackRecord = (db: D1Database, nowMs: number): Promise<TrackRecord> =>
  cached(`calls:${bucketOf(nowMs, CALLS_CACHE_SECONDS)}`, CALLS_CACHE_SECONDS, () => readTrackRecord(db))
