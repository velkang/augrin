import { describe, expect, it } from 'vitest'
import { basescanTx, callHeadline, callShareText, hitRateText, isRecentCall, outcomeLabel } from '../src/lib/calls'
import type { CallView } from '../src/lib/types'

const call = (o: Partial<CallView> = {}): CallView => ({
  callId: 1, ticker: 'NVDA', direction: 'up', outcome: 'pending', author: '0xcc', isAugrin: true, counted: true, lowConfidence: false,
  committedAt: 1_796_000_000, resolveAfter: 1_796_051_400, gapAtCommit: 0.0187, refPrice: 134, refUpdatedAt: 1_795_800_000,
  resolvedPrice: null, resolvedUpdatedAt: null, resolver: null, commitTx: '0xabc', resolveTx: null, reasonHash: '0x1', reason: null, ...o,
})

describe('outcomeLabel', () => {
  it('names every outcome in words, not colour alone', () => {
    expect(outcomeLabel('hit')).toEqual({ text: '✓ Called it', tone: 'up' })
    expect(outcomeLabel('miss')).toEqual({ text: '✗ Missed', tone: 'down' })
    expect(outcomeLabel('flat')).toEqual({ text: '= Flat', tone: 'flat' })
    expect(outcomeLabel('void')).toEqual({ text: 'Void', tone: 'flat' })
    expect(outcomeLabel('pending')).toEqual({ text: 'Settles at the open', tone: 'flat' })
  })
})

describe('callHeadline', () => {
  it('says the direction against the reference price, never "close"', () => {
    expect(callHeadline(call())).toBe('▲ Above $134.00 at the open')
    expect(callHeadline(call({ direction: 'down', refPrice: 0.5 }))).toBe('▼ Below $0.5000 at the open')
  })
})

describe('hitRateText', () => {
  it('shows hits over settled calls, or that none have settled', () => {
    expect(hitRateText({ hit: 0, miss: 0, flat: 0, void: 1, pending: 3, hitRate: null })).toBe('No settled calls yet')
    expect(hitRateText({ hit: 7, miss: 2, flat: 1, void: 0, pending: 0, hitRate: 0.7 })).toBe('7 of 10 (70%)')
  })
})

describe('isRecentCall', () => {
  it('keeps a pending call, or one settled in the last 3 days', () => {
    const now = 1_796_100_000_000
    expect(isRecentCall(call(), now)).toBe(true)
    expect(isRecentCall(call({ outcome: 'hit', resolvedUpdatedAt: now / 1000 - 86_400 }), now)).toBe(true)
    expect(isRecentCall(call({ outcome: 'hit', resolvedUpdatedAt: now / 1000 - 4 * 86_400 }), now)).toBe(false)
    expect(isRecentCall(call({ outcome: 'void', resolvedUpdatedAt: null, resolveAfter: now / 1000 - 4 * 86_400 }), now)).toBe(false)
  })
})

describe('basescanTx', () => {
  it('links only a well-formed tx hash', () => {
    const hash = `0x${'ab'.repeat(32)}`
    expect(basescanTx(hash)).toBe(`https://basescan.org/tx/${hash}`)
    expect(basescanTx('')).toBeNull()
    expect(basescanTx(null)).toBeNull()
    expect(basescanTx('0xabc')).toBeNull()
    expect(basescanTx(`javascript:alert(1)//${'a'.repeat(64)}`)).toBeNull()
  })
})

describe('callShareText', () => {
  it('says what was called and how it went', () => {
    expect(callShareText(call({ direction: 'down', outcome: 'hit' }), 'SanDisk')).toBe('Augrin called SanDisk lower for the open. Called it.')
    expect(callShareText(call({ direction: 'up', outcome: 'miss' }), 'NVIDIA')).toBe('Augrin called NVIDIA higher for the open. Missed.')
    expect(callShareText(call({ direction: 'up', outcome: 'pending' }), 'Apple')).toBe('Augrin called Apple higher for the open. Settles at the open, onchain.')
  })
})
