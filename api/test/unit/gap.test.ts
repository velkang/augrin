import { describe, expect, it } from 'vitest'
import { computeGap, type GapInput } from '../../src/gap'
import { marketStatus } from '../../src/calendar'

const utc = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi)
const NOW = utc(2026, 11, 21, 12)
const base: GapInput = {
  poolPrice: 131.12,
  feedPrice: 129.82,
  feedUpdatedAt: utc(2026, 11, 20, 20, 59) / 1000,
  paused: false,
  liquidity: { depthUsd: 1_300_000 },
  nowMs: NOW,
  market: marketStatus(NOW),
}

describe('computeGap', () => {
  it('is pool ÷ feed − 1, with no extra multiplier', () => {
    const g = computeGap(base)
    expect(g.status).toBe('ok')
    expect(g.gap).toBeCloseTo(131.12 / 129.82 - 1, 10)
    expect(g.gapBps).toBe(100)
    expect(g.direction).toBe('up')
  })

  it('labels the reference as the last oracle price with its time and age, never "close"', () => {
    const g = computeGap(base)
    expect(g.oracleLabel).toBe('last oracle price · Fri 3:59 PM ET')
    expect(g.oracleAgeHours).toBeCloseTo(15.02, 2)
    expect(g.oracleLabel).not.toMatch(/close/i)
  })

  it('flags an oracle update well before the last close as stale', () => {
    const g = computeGap({ ...base, feedUpdatedAt: utc(2026, 11, 20, 15) / 1000 })
    expect(g.staleBeforeClose).toBe(true)
    expect(computeGap(base).staleBeforeClose).toBe(false)
  })

  it('makes a headline only when |gap| ≥ 1%, liquidity is ok and the market is closed', () => {
    expect(computeGap(base).headline).toBe(true)
    expect(computeGap({ ...base, poolPrice: 130.5 }).headline).toBe(false)
    // Depth only (volume dropped on Day 3): a pool under $200K is thin.
    expect(computeGap({ ...base, liquidity: { depthUsd: 199_999 } })).toMatchObject({ headline: false, liquidity: 'thin' })
    expect(computeGap({ ...base, liquidity: { depthUsd: 200_000 } })).toMatchObject({ headline: true, liquidity: 'ok' })
    expect(computeGap({ ...base, liquidity: null })).toMatchObject({ headline: false, liquidity: 'unknown' })
    const open = utc(2026, 11, 23, 15)
    expect(computeGap({ ...base, nowMs: open, market: marketStatus(open) }).headline).toBe(false)
  })

  it('treats a downward gap as down and a tiny one as flat', () => {
    expect(computeGap({ ...base, poolPrice: 127 }).direction).toBe('down')
    expect(computeGap({ ...base, poolPrice: 129.83 }).direction).toBe('flat')
  })

  it('hides the gap and explains why when the registry pause flag is set', () => {
    const g = computeGap({ ...base, paused: true })
    expect(g).toMatchObject({ status: 'paused', gap: null, gapBps: null, headline: false })
    expect(g.note).toMatch(/corporate action/i)
  })

  it('returns no-data when a price is missing or not positive', () => {
    expect(computeGap({ ...base, poolPrice: null })).toMatchObject({ status: 'no-data', gap: null, headline: false })
    expect(computeGap({ ...base, feedPrice: 0 })).toMatchObject({ status: 'no-data', gap: null })
    expect(computeGap({ ...base, feedUpdatedAt: null }).oracleLabel).toBe('last oracle price · unknown')
    expect(computeGap({ ...base, feedUpdatedAt: 0 })).toMatchObject({ oracleLabel: 'last oracle price · unknown', staleBeforeClose: false })
  })

  it('treats an unknown pause flag as not paused but says so', () => {
    expect(computeGap({ ...base, paused: null })).toMatchObject({ status: 'ok', note: 'pause flag unavailable' })
  })
})
