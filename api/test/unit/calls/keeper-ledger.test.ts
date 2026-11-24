import { describe, expect, it } from 'vitest'
import { decide, type LedgerEntry } from '../../../src/calls/keeper-ledger'

const NOW = 1_800_000_000_000
const entry = (o: Partial<LedgerEntry> = {}): LedgerEntry => ({ job: 'commit', windowKey: 'w', nonce: 7, txHash: '0xabc', sentAt: NOW - 60_000, sends: 1, ...o })

describe('decide', () => {
  it('sends with a fresh nonce when nothing was sent', () => {
    expect(decide(null, 7, null, NOW)).toEqual({ kind: 'send', fresh: true })
  })

  it('is done once the nonce is used onchain, unless our receipt says reverted', () => {
    expect(decide(entry(), 8, 'success', NOW)).toEqual({ kind: 'mined' })
    expect(decide(entry(), 8, 'unknown', NOW)).toEqual({ kind: 'mined' }) // mined by a replacement we can't see: never resend
    expect(decide(entry({ txHash: null }), 8, null, NOW)).toEqual({ kind: 'mined' })
    expect(decide(entry(), 8, 'reverted', NOW)).toEqual({ kind: 'send', fresh: true })
  })

  it('waits on an unmined tx, then replaces it at the same nonce', () => {
    expect(decide(entry(), 7, null, NOW)).toEqual({ kind: 'wait' })
    expect(decide(entry({ sentAt: NOW - 5 * 60_000 }), 7, null, NOW)).toEqual({ kind: 'send', fresh: false })
  })

  it('stops after three sends in a window', () => {
    expect(decide(entry({ sends: 3 }), 8, 'reverted', NOW)).toEqual({ kind: 'stop' })
    expect(decide(entry({ sends: 3, sentAt: NOW - 5 * 60_000 }), 7, null, NOW)).toEqual({ kind: 'stop' })
  })
})
