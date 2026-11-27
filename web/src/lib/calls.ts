import { formatPrice, type Tone } from './format'
import type { CallOutcome, CallView, Tally } from './types'

const RECENT_SECONDS = 3 * 86_400

const OUTCOMES: Readonly<Record<CallOutcome, { readonly text: string; readonly tone: Tone }>> = {
  hit: { text: '✓ Called it', tone: 'up' },
  miss: { text: '✗ Missed', tone: 'down' },
  flat: { text: '= Flat', tone: 'flat' },
  void: { text: 'Void', tone: 'flat' },
  pending: { text: 'Settles at the open', tone: 'flat' },
}

export const outcomeLabel = (outcome: CallOutcome): { readonly text: string; readonly tone: Tone } => OUTCOMES[outcome]

/** e.g. "▲ Above $134.00 at the open": the call is against the last oracle price, never a "close". */
export const callHeadline = (call: CallView): string =>
  `${call.direction === 'up' ? '▲ Above' : '▼ Below'} ${formatPrice(call.refPrice)} at the open`

export function hitRateText(t: Tally): string {
  const settled = t.hit + t.miss + t.flat
  if (settled === 0) return 'No settled calls yet'
  return `${t.hit} of ${settled} (${Math.round((t.hit / settled) * 100)}%)`
}

/** The post text for sharing a call, e.g. "Augrin called SanDisk lower for the open. Called it." */
export function callShareText(call: CallView, company: string): string {
  const verdict = call.outcome === 'pending' ? 'Settles at the open, onchain.' : `${outcomeLabel(call.outcome).text.replace(/^[^A-Za-z]+/, '')}.`
  return `Augrin called ${company} ${call.direction === 'up' ? 'higher' : 'lower'} for the open. ${verdict}`
}

/** Shown on the ticker page: a pending call, or one settled in the last three days. */
export function isRecentCall(call: CallView, nowMs: number): boolean {
  if (call.outcome === 'pending') return true
  const settledAt = call.resolvedUpdatedAt ?? call.resolveAfter
  return nowMs / 1000 - settledAt <= RECENT_SECONDS
}

/** A Basescan link, or null unless `hash` is a 32-byte tx hash (it comes from an indexer). */
export const basescanTx = (hash: string | null): string | null => (hash && /^0x[0-9a-fA-F]{64}$/.test(hash) ? `https://basescan.org/tx/${hash}` : null)
export const basescanAddress = (address: string): string => `https://basescan.org/address/${address}`
