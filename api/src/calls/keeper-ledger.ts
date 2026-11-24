import { KEEPER_MAX_SENDS, KEEPER_TX_STALE_MS } from '../config'

export type KeeperJob = 'commit' | 'resolve'
/** From a receipt; 'unknown' when the RPC has no receipt for that hash. */
export type Receipt = 'success' | 'reverted' | 'unknown'

export interface LedgerEntry {
  readonly job: KeeperJob
  readonly windowKey: string
  readonly nonce: number
  readonly txHash: string | null
  readonly sentAt: number
  readonly sends: number
}

/** What a job may do now for its window. */
export type Decision =
  | { readonly kind: 'send'; readonly fresh: boolean }
  | { readonly kind: 'wait' }
  | { readonly kind: 'mined' }
  | { readonly kind: 'stop' }

interface Row { nonce: number; tx_hash: string | null; sent_at: number; sends: number }

export async function readEntry(db: D1Database, job: KeeperJob, windowKey: string): Promise<LedgerEntry | null> {
  const row = await db.prepare('SELECT nonce, tx_hash, sent_at, sends FROM keeper_txs WHERE job = ? AND window_key = ?').bind(job, windowKey).first<Row>()
  return row ? { job, windowKey, nonce: row.nonce, txHash: row.tx_hash, sentAt: row.sent_at, sends: row.sends } : null
}

export async function writeEntry(db: D1Database, e: LedgerEntry): Promise<void> {
  await db
    .prepare('INSERT OR REPLACE INTO keeper_txs (job, window_key, nonce, tx_hash, sent_at, sends) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(e.job, e.windowKey, e.nonce, e.txHash, e.sentAt, e.sends)
    .run()
}

export async function deleteEntry(db: D1Database, job: KeeperJob, windowKey: string): Promise<void> {
  await db.prepare('DELETE FROM keeper_txs WHERE job = ? AND window_key = ?').bind(job, windowKey).run()
}

/**
 * The rules that keep one window to one mined tx:
 * - nothing sent yet: send with a fresh nonce;
 * - the entry's nonce is used onchain (mined): done, unless our receipt says reverted (then a fresh retry);
 * - not mined yet: wait, then replace at the same nonce (only one can ever be mined);
 * - never more than KEEPER_MAX_SENDS per window.
 */
export function decide(entry: LedgerEntry | null, minedNonce: number, receipt: Receipt | null, nowMs: number): Decision {
  if (!entry) return { kind: 'send', fresh: true }
  const capped = entry.sends >= KEEPER_MAX_SENDS
  if (minedNonce > entry.nonce) {
    if (receipt !== 'reverted') return { kind: 'mined' }
    return capped ? { kind: 'stop' } : { kind: 'send', fresh: true }
  }
  if (nowMs - entry.sentAt < KEEPER_TX_STALE_MS) return { kind: 'wait' }
  return capped ? { kind: 'stop' } : { kind: 'send', fresh: false }
}
