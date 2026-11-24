import type { Hex } from 'viem'
import { decide, deleteEntry, readEntry, writeEntry, type KeeperJob } from './keeper-ledger'
import type { KeeperWallet, SendOptions } from './keeper-wallet'

export interface SendOnceInput {
  readonly db: D1Database
  readonly wallet: KeeperWallet
  readonly job: KeeperJob
  readonly windowKey: string
  readonly nowMs: number
  /** 'done': a mined tx ends the window (commit). 'next': a mined tx frees the window for the next batch (resolve). */
  readonly afterMined: 'done' | 'next'
  readonly send: (options: SendOptions) => Promise<Hex>
}

/**
 * Sends at most one tx for the window, following the ledger rules (keeper-ledger.ts `decide`). The entry, with its
 * nonce, is written before signing: if the tick dies mid-send, the next one can only replace that nonce.
 */
export async function sendOnce(input: SendOnceInput): Promise<Hex | null> {
  const { db, wallet, job, windowKey, nowMs } = input
  const entry = await readEntry(db, job, windowKey)
  const { mined, pending } = await wallet.nonces()
  const receipt = entry?.txHash && mined > entry.nonce ? await wallet.receipt(entry.txHash) : null
  const decision = decide(entry, mined, receipt, nowMs)
  if (decision.kind === 'mined' && input.afterMined === 'next') {
    await deleteEntry(db, job, windowKey)
    return sendOnce(input)
  }
  if (decision.kind !== 'send') return null
  const nonce = decision.fresh || !entry ? pending : entry.nonce
  const base = { job, windowKey, nonce, sentAt: nowMs, sends: (entry?.sends ?? 0) + 1 }
  await writeEntry(db, { ...base, txHash: null })
  const txHash = await input.send({ nonce, replace: !decision.fresh })
  await writeEntry(db, { ...base, txHash })
  return txHash
}
