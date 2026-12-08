import { describe, expect, it } from 'vitest'
import { callWindow, canSettle, leaderboard } from '../src/lib/user-calls'
import type { CallView, Market } from '../src/lib/types'

const HOUR = 3_600_000
// Sat Dec 12 2026 15:00 UTC; Friday's last feed update 20:00 ET Fri = 01:00 UTC Sat; next open Mon 14:30 UTC
const NOW = Date.UTC(2026, 11, 12, 15)
const FEED_S = Date.UTC(2026, 11, 12, 1) / 1000
const weekend: Market = {
  open: false, phase: 'weekend', sessionOpenMs: 0, lastCloseMs: Date.UTC(2026, 11, 11, 21), nextOpenMs: Date.UTC(2026, 11, 14, 14, 30),
  nextCloseMs: Date.UTC(2026, 11, 14, 21), closedHours: 65.5, longWeekend: false,
}

describe('callWindow', () => {
  it('is open once Wall Street\'s price has been still 12 hours, settling at the next open', () => {
    expect(callWindow({ market: weekend, feedUpdatedAt: FEED_S, paused: false, nowMs: NOW })).toEqual({ open: true, resolveAfter: Date.UTC(2026, 11, 14, 14, 30) / 1000 })
  })

  it('says when it opens while the price is still fresh', () => {
    expect(callWindow({ market: weekend, feedUpdatedAt: FEED_S, paused: false, nowMs: FEED_S * 1000 + 5 * HOUR })).toEqual({
      open: false, reason: "Calls open once Wall Street's price has been still for 12 hours.", opensAtMs: FEED_S * 1000 + 12 * HOUR + 10 * 60_000,
    })
    // within the 10-minute margin of 12 hours: still closed; just past it: open
    expect(callWindow({ market: weekend, feedUpdatedAt: FEED_S, paused: false, nowMs: FEED_S * 1000 + 12 * HOUR + 5 * 60_000 }).open).toBe(false)
    expect(callWindow({ market: weekend, feedUpdatedAt: FEED_S, paused: false, nowMs: FEED_S * 1000 + 12 * HOUR + 11 * 60_000 }).open).toBe(true)
  })

  it('is closed while Wall Street trades, near the open, or when the oracle is paused', () => {
    const open: Market = { open: true, phase: 'open', sessionOpenMs: 0, closesAtMs: 0 }
    expect(callWindow({ market: open, feedUpdatedAt: FEED_S, paused: false, nowMs: NOW })).toMatchObject({ open: false, reason: 'Wall Street is open. Calls open again after the close.' })
    const soon = { ...weekend, nextOpenMs: NOW + 6 * HOUR + 5 * 60_000 }
    expect(callWindow({ market: soon, feedUpdatedAt: FEED_S, paused: false, nowMs: NOW })).toMatchObject({ open: false, reason: 'Too close to the open: a call must be made 6 hours before it.' })
    expect(callWindow({ market: weekend, feedUpdatedAt: FEED_S, paused: true, nowMs: NOW })).toMatchObject({ open: false, reason: 'The oracle is paused for a corporate action.' })
    expect(callWindow({ market: weekend, feedUpdatedAt: null, paused: false, nowMs: NOW })).toMatchObject({ open: false, reason: "Wall Street's price can't be read right now." })
  })
})

const call = (o: Partial<CallView>): CallView => ({
  callId: 1, ticker: 'NVDA', direction: 'up', outcome: 'pending', author: '0xa', isAugrin: false, counted: false, lowConfidence: null,
  committedAt: 0, resolveAfter: Date.UTC(2026, 11, 14, 14, 30) / 1000, gapAtCommit: 0.02, refPrice: 1, refUpdatedAt: 0, resolvedPrice: null,
  resolvedUpdatedAt: null, resolver: null, commitTx: '0x1', resolveTx: null, reasonHash: '0x', reason: null, ...o,
})

describe('canSettle', () => {
  it('is true for a pending call once its open has passed', () => {
    expect(canSettle(call({}), Date.UTC(2026, 11, 14, 14, 31))).toBe(true)
    expect(canSettle(call({}), Date.UTC(2026, 11, 14, 14, 29))).toBe(false)
    expect(canSettle(call({ outcome: 'hit' }), Date.UTC(2026, 11, 15))).toBe(false)
  })
})

describe('leaderboard', () => {
  const KEEPER = '0x28dfb0fbf503f37895617ea10d09acf49a54cf46'
  const A = '0x1111111111111111111111111111111111111111'
  const B = '0x2222222222222222222222222222222222222222'
  const H = '0x3333333333333333333333333333333333333333'

  it('ranks by hit rate once a wallet has 3 settled calls, Augrin counted under its rule', () => {
    const calls = [
      call({ author: KEEPER, isAugrin: true, counted: true, outcome: 'hit' }), call({ author: KEEPER, isAugrin: true, counted: true, outcome: 'hit' }),
      call({ author: KEEPER, isAugrin: true, counted: true, outcome: 'miss' }), call({ author: KEEPER, isAugrin: true, counted: false, outcome: 'miss' }),
      ...['NVDA', 'AAPL', 'TSLA'].map((t) => call({ author: A, ticker: t, outcome: 'hit' })), call({ author: A, ticker: 'META', outcome: 'pending' }),
      call({ author: B, outcome: 'hit' }), call({ author: B, ticker: 'AAPL', outcome: 'void' }),
    ]
    expect(leaderboard(calls)).toEqual([
      { author: A, label: '0x1111…1111', isAugrin: false, hits: 3, settled: 3, pending: 1, hitRate: 1 },
      { author: KEEPER, label: 'Augrin', isAugrin: true, hits: 2, settled: 3, pending: 0, hitRate: 2 / 3 },
      { author: B, label: '0x2222…2222', isAugrin: false, hits: 1, settled: 1, pending: 0, hitRate: 1 },
    ])
  })

  it('does not count hedged calls (both directions on one stock for one open)', () => {
    const calls = [call({ author: H, direction: 'up', outcome: 'hit' }), call({ author: H, direction: 'down', outcome: 'miss' })]
    expect(leaderboard(calls)).toEqual([{ author: H, label: '0x3333…3333', isAugrin: false, hits: 0, settled: 0, pending: 0, hitRate: null }])
  })
})

describe('plainError', () => {
  it('names a declined request, CallLog errors in plain words, and keeps others short', async () => {
    const { plainError } = await import('../src/wallet/call-log')
    expect(plainError(Object.assign(new Error('wrapped'), { cause: { name: 'UserRejectedRequestError' } }))).toBe('Cancelled in your wallet. Nothing was sent.')
    expect(plainError({ code: 4001 })).toBe('Cancelled in your wallet. Nothing was sent.')
    expect(plainError(new Error('The contract reverted with FeedNotHeld(1, 43200)\nmore'))).toBe("Wall Street's price hasn't been still for 12 hours yet.")
    expect(plainError(new Error('RPC rejected the request: rate limited\nstack'))).toBe('RPC rejected the request: rate limited')
  })
})
