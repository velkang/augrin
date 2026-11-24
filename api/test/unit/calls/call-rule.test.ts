import { describe, expect, it } from 'vitest'
import { keccak256, toBytes } from 'viem'
import { inCommitWindow, planCalls, type TickerGap } from '../../../src/calls/call-rule'

const utc = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi)
/** Sun 29 Nov 2026 19:30 ET (EST) = Mon 00:30 UTC. Next open Mon 30 Nov 9:30 ET. */
const SUNDAY_1930 = utc(2026, 11, 30, 0, 30)
const MONDAY_OPEN_S = utc(2026, 11, 30, 14, 30) / 1000
const FRIDAY_8PM_S = utc(2026, 11, 28, 1) / 1000

const gap = (ticker: string, value: number, extra: Partial<TickerGap['gap'] & object> = {}): TickerGap => ({
  ticker,
  gap: { twapPrice: 101, feedPrice: 100, feedUpdatedAt: FRIDAY_8PM_S, multiplier: 1, paused: false, gap: value, ...extra },
})

describe('inCommitWindow', () => {
  it('is open Sun 19:30–19:55 ET, before the feeds restart at 20:00', () => {
    expect(inCommitWindow(SUNDAY_1930)).toBe(true)
    expect(inCommitWindow(SUNDAY_1930 + 25 * 60_000)).toBe(true)
    expect(inCommitWindow(SUNDAY_1930 - 60_000)).toBe(false)
    expect(inCommitWindow(SUNDAY_1930 + 26 * 60_000)).toBe(false)
    expect(inCommitWindow(SUNDAY_1930 - 86_400_000)).toBe(false) // Saturday
  })

  it('follows daylight saving (EDT: Sun 19:30 ET = 23:30 UTC)', () => {
    expect(inCommitWindow(utc(2026, 6, 21, 23, 30))).toBe(true)
    expect(inCommitWindow(utc(2026, 6, 22, 0, 30))).toBe(false)
  })
})

describe('planCalls', () => {
  it('calls direction from the sign of the onchain gap, only when |gap| >= 1%', () => {
    const plans = planCalls([gap('NVDA', 0.0187), gap('TSLA', -0.012), gap('AAPL', 0.0099), gap('MSFT', -0.004)], SUNDAY_1930)
    expect(plans.map((p) => [p.ticker, p.direction])).toEqual([['NVDA', 'up'], ['TSLA', 'down']])
    expect(plans[0]).toMatchObject({ resolveAfter: MONDAY_OPEN_S, lowConfidence: false, gap: 0.0187 })
  })

  it('skips paused tickers, unread gaps and feeds updated less than 12 h ago', () => {
    const fresh = gap('META', 0.05, { feedUpdatedAt: SUNDAY_1930 / 1000 - 11 * 3600 })
    const plans = planCalls([gap('AMZN', 0.05, { paused: true }), { ticker: 'GOOGL', gap: null }, fresh], SUNDAY_1930)
    expect(plans).toEqual([])
  })

  it('marks calls on a long weekend low confidence (MLK Day: opens Tuesday)', () => {
    const sunday = utc(2027, 1, 18, 0, 30) // Sun 17 Jan 2027 19:30 ET
    const [plan] = planCalls([gap('NVDA', 0.02, { feedUpdatedAt: sunday / 1000 - 40 * 3600 })], sunday)
    expect(plan).toMatchObject({ lowConfidence: true, resolveAfter: utc(2027, 1, 19, 14, 30) / 1000 })
  })

  it('hashes a reason anyone can check against the stored text', () => {
    const [plan] = planCalls([gap('NVDA', 0.0187)], SUNDAY_1930)
    expect(JSON.parse(plan.reason)).toEqual({
      v: 1, ticker: 'NVDA', direction: 'up', gap: 0.0187, rule: '|onchain gap| >= 1% on Sunday 19:30 ET', lowConfidence: false, resolveAfter: MONDAY_OPEN_S,
    })
    expect(plan.reasonHash).toBe(keccak256(toBytes(plan.reason)))
  })

  it('makes no calls outside the commit window or while the market is open', () => {
    expect(planCalls([gap('NVDA', 0.05)], SUNDAY_1930 - 3_600_000)).toEqual([])
    expect(planCalls([gap('NVDA', 0.05)], utc(2026, 11, 30, 15))).toEqual([])
  })
})
