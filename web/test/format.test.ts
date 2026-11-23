import { describe, expect, it } from 'vitest'
import { formatCountdown, formatGap, formatPrice, formatUsdCompact, marketBanner } from '../src/lib/format'

describe('formatPrice', () => {
  it('shows dollars with two decimals, and more below $1', () => {
    expect(formatPrice(136.164)).toBe('$136.16')
    expect(formatPrice(1234.5)).toBe('$1,234.50')
    expect(formatPrice(0.12345)).toBe('$0.1235')
    expect(formatPrice(null)).toBe('—')
  })
})

describe('formatGap', () => {
  it('has a sign and an arrow, never colour alone', () => {
    expect(formatGap(0.01234)).toEqual({ text: '▲ 1.23%', tone: 'up' })
    expect(formatGap(-0.0021)).toEqual({ text: '▼ 0.21%', tone: 'down' })
    expect(formatGap(0.0001)).toEqual({ text: '0.01%', tone: 'flat' })
    expect(formatGap(null)).toEqual({ text: '—', tone: 'flat' })
  })
})

describe('formatUsdCompact', () => {
  it('abbreviates large amounts', () => {
    expect(formatUsdCompact(24_657_812)).toBe('$24.7M')
    expect(formatUsdCompact(383_496)).toBe('$383K')
    expect(formatUsdCompact(950)).toBe('$950')
    expect(formatUsdCompact(null)).toBe('—')
  })
})

describe('formatCountdown', () => {
  it('shows hours and minutes, or minutes alone near the end', () => {
    expect(formatCountdown(41 * 3_600_000 + 12 * 60_000 + 30_000)).toBe('41h 12m')
    expect(formatCountdown(9 * 60_000 + 59_000)).toBe('9m')
    expect(formatCountdown(20_000)).toBe('<1m')
    expect(formatCountdown(-5)).toBe('now')
  })
})

describe('marketBanner', () => {
  const now = Date.UTC(2026, 10, 21, 12)
  it('closed: says when Wall St opens', () => {
    expect(marketBanner({ open: false, phase: 'weekend', nextOpenMs: now + 41 * 3_600_000 + 12 * 60_000, longWeekend: false }, now)).toBe(
      'Wall St closed · opens in 41h 12m',
    )
  })
  it('closed on a long weekend: flags it', () => {
    expect(marketBanner({ open: false, phase: 'holiday', nextOpenMs: now + 3_600_000, longWeekend: true }, now)).toBe(
      'Wall St closed (long weekend) · opens in 1h 0m',
    )
  })
  it('open: says when it closes', () => {
    expect(marketBanner({ open: true, phase: 'open', closesAtMs: now + 2 * 3_600_000 + 3 * 60_000 }, now)).toBe('Market open · closes in 2h 3m')
  })
})
