import { EXPLAIN_CLAIM_WINDOW_SECONDS } from './config'

export type ClaimOutcome = 'running' | 'ok' | 'failed'

export const claimWindowOf = (nowMs: number): number =>
  Math.floor(nowMs / 1000 / EXPLAIN_CLAIM_WINDOW_SECONDS) * EXPLAIN_CLAIM_WINDOW_SECONDS

/** true if this request won the right to generate for the ticker in the current window (one row write). */
export async function claimExplanation(db: D1Database, ticker: string, nowMs: number): Promise<boolean> {
  const res = await db
    .prepare('INSERT OR IGNORE INTO explain_claims (ticker, window_ts, claimed_at) VALUES (?, ?, ?)')
    .bind(ticker, claimWindowOf(nowMs), nowMs)
    .run()
  return (res.meta.changes ?? 0) === 1
}

/** The current window's attempt, if any (one primary-key row). */
export async function readClaim(db: D1Database, ticker: string, nowMs: number): Promise<ClaimOutcome | null> {
  const row = await db
    .prepare('SELECT outcome FROM explain_claims WHERE ticker = ? AND window_ts = ?')
    .bind(ticker, claimWindowOf(nowMs))
    .first<{ outcome: 'ok' | 'failed' | null }>()
  return row ? (row.outcome ?? 'running') : null
}

export async function finishClaim(db: D1Database, ticker: string, nowMs: number, outcome: 'ok' | 'failed'): Promise<void> {
  await db.prepare('UPDATE explain_claims SET outcome = ? WHERE ticker = ? AND window_ts = ?').bind(outcome, ticker, claimWindowOf(nowMs)).run()
}
