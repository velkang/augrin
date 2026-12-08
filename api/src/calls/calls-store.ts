import type { Direction } from './call-rule'
import type { Outcome } from './call-log-abi'

export interface CallRow {
  readonly callId: number
  readonly author: string
  readonly ticker: string
  readonly direction: Direction
  readonly committedAt: number
  readonly resolveAfter: number
  readonly refRoundId: string
  readonly refPrice: number
  readonly refUpdatedAt: number
  readonly gapAtCommit: number
  readonly reasonHash: string
  readonly outcome: Outcome
  readonly resolvedRoundId: string | null
  readonly resolvedPrice: number | null
  readonly resolvedUpdatedAt: number | null
  readonly resolver: string | null
  readonly commitTx: string
  readonly resolveTx: string | null
}

interface Row {
  call_id: number; author: string; ticker: string; direction: Direction; committed_at: number; resolve_after: number
  ref_round_id: string; ref_price: number; ref_updated_at: number; gap_at_commit: number; reason_hash: string; outcome: Outcome
  resolved_round_id: string | null; resolved_price: number | null; resolved_updated_at: number | null; resolver: string | null
  commit_tx: string; resolve_tx: string | null
}

const fromRow = (r: Row): CallRow => ({
  callId: r.call_id, author: r.author, ticker: r.ticker, direction: r.direction, committedAt: r.committed_at, resolveAfter: r.resolve_after,
  refRoundId: r.ref_round_id, refPrice: r.ref_price, refUpdatedAt: r.ref_updated_at, gapAtCommit: r.gap_at_commit, reasonHash: r.reason_hash,
  outcome: r.outcome, resolvedRoundId: r.resolved_round_id, resolvedPrice: r.resolved_price, resolvedUpdatedAt: r.resolved_updated_at,
  resolver: r.resolver, commitTx: r.commit_tx, resolveTx: r.resolve_tx,
})

/** Insert or refresh calls; tx hashes and the resolver are kept once known. */
export function upsertCalls(db: D1Database, rows: readonly CallRow[]): Promise<unknown> {
  if (rows.length === 0) return Promise.resolve()
  const sql = `INSERT INTO calls (call_id, author, ticker, direction, committed_at, resolve_after, ref_round_id, ref_price, ref_updated_at,
      gap_at_commit, reason_hash, outcome, resolved_round_id, resolved_price, resolved_updated_at, resolver, commit_tx, resolve_tx)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (call_id) DO UPDATE SET author = excluded.author, ticker = excluded.ticker, direction = excluded.direction,
      committed_at = excluded.committed_at, resolve_after = excluded.resolve_after, ref_round_id = excluded.ref_round_id,
      ref_price = excluded.ref_price, ref_updated_at = excluded.ref_updated_at, gap_at_commit = excluded.gap_at_commit,
      reason_hash = excluded.reason_hash, outcome = excluded.outcome, resolved_round_id = excluded.resolved_round_id,
      resolved_price = excluded.resolved_price, resolved_updated_at = excluded.resolved_updated_at,
      resolver = COALESCE(excluded.resolver, calls.resolver), resolve_tx = COALESCE(excluded.resolve_tx, calls.resolve_tx),
      commit_tx = CASE WHEN excluded.commit_tx = '' THEN calls.commit_tx ELSE excluded.commit_tx END`
  return db.batch(rows.map((c) => db.prepare(sql).bind(
    c.callId, c.author, c.ticker, c.direction, c.committedAt, c.resolveAfter, c.refRoundId, c.refPrice, c.refUpdatedAt, c.gapAtCommit,
    c.reasonHash, c.outcome, c.resolvedRoundId, c.resolvedPrice, c.resolvedUpdatedAt, c.resolver, c.commitTx, c.resolveTx,
  )))
}

/** Pending calls whose resolveAfter has passed (index on outcome, resolve_after). */
/**
 * One author's pending calls that are due (resolve_after <= dueBy) and not yet past the void window. Filtering in SQL
 * keeps the keeper's tick small however many calls other wallets leave unsettled.
 */
export async function readDueCalls(db: D1Database, author: string, dueBy: number, notBefore: number): Promise<readonly CallRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM calls WHERE author = ? AND outcome = 'pending' AND resolve_after <= ? AND resolve_after > ? ORDER BY call_id")
    .bind(author.toLowerCase(), dueBy, notBefore)
    .all<Row>()
  return results.map(fromRow)
}

/** One call by id, or null. */
export async function readCall(db: D1Database, callId: number): Promise<CallRow | null> {
  const row = await db.prepare('SELECT * FROM calls WHERE call_id = ?').bind(callId).first<Row>()
  return row ? fromRow(row) : null
}

/** Every call, newest first. Calls are few (about ten a week), so the whole table is read. */
export async function readAllCalls(db: D1Database): Promise<readonly CallRow[]> {
  const { results } = await db.prepare('SELECT * FROM calls ORDER BY call_id DESC').all<Row>()
  return results.map(fromRow)
}

export async function hasCallsFor(db: D1Database, author: string, resolveAfter: number): Promise<boolean> {
  const row = await db.prepare('SELECT 1 AS x FROM calls WHERE author = ? AND resolve_after = ? LIMIT 1').bind(author.toLowerCase(), resolveAfter).first()
  return row !== null
}

export async function saveReasons(db: D1Database, reasons: readonly { readonly reasonHash: string; readonly reason: string }[]): Promise<void> {
  if (reasons.length === 0) return
  await db.batch(reasons.map((r) => db.prepare('INSERT OR IGNORE INTO call_reasons (reason_hash, body) VALUES (?, ?)').bind(r.reasonHash, r.reason)))
}

export async function readCursor(db: D1Database, name: string): Promise<number | null> {
  const row = await db.prepare('SELECT next_block FROM index_cursors WHERE name = ?').bind(name).first<{ next_block: number }>()
  return row?.next_block ?? null
}

export const cursorStatement = (db: D1Database, name: string, nextBlock: number): D1PreparedStatement =>
  db.prepare('INSERT INTO index_cursors (name, next_block) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET next_block = excluded.next_block').bind(name, nextBlock)
