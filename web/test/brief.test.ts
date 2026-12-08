import { describe, expect, it } from 'vitest'
import { briefStory, companyOf, countdownWords, featurePaths, gapBar, nextSteps, oneToWatch, shortCountdown } from '../src/lib/brief'
import type { BoardRow, Market } from '../src/lib/types'

const row = (ticker: string, gap: number | null, o: Partial<BoardRow> = {}): BoardRow => ({
  ticker, symbol: `${ticker}c`, status: 'ok', gap, gapBps: null, direction: null, headline: gap !== null && Math.abs(gap) >= 0.01,
  liquidity: 'ok', oracleLabel: 'last oracle price · Wed 7:47 PM ET', staleBeforeClose: false, note: null, poolPrice: 100, feedPrice: 101,
  multiplier: 1, depthUsd: 1e6, volume24hUsd: null, spark: [], ...o,
})

// Thu Nov 26 2026 (Thanksgiving) 14:00 UTC; next open Fri 9:30 ET, early close 13:00 ET; call Sun 19:30 ET.
const NOW = Date.UTC(2026, 10, 26, 14)
const holiday: Market = {
  open: false, phase: 'holiday', sessionOpenMs: Date.UTC(2026, 10, 25, 14, 30), lastCloseMs: Date.UTC(2026, 10, 25, 21),
  nextOpenMs: Date.UTC(2026, 10, 27, 14, 30), nextCloseMs: Date.UTC(2026, 10, 27, 18), closedHours: 41.5, longWeekend: false,
}
const open: Market = { open: true, phase: 'open', sessionOpenMs: Date.UTC(2026, 10, 27, 14, 30), closesAtMs: Date.UTC(2026, 10, 27, 18) }

describe('companyOf', () => {
  it('names the ten tickers and falls back to the ticker', () => {
    expect(companyOf('SNDK')).toBe('SanDisk')
    expect(companyOf('SPCX')).toBe('SpaceX')
    expect(companyOf('XYZ')).toBe('XYZ')
  })
})

describe('briefStory', () => {
  const rows = [row('SNDK', -0.0118), row('NVDA', -0.0062), row('MSFT', 0.0055), row('AMZN', 0.0004)]

  it('leads with the one stock past the line', () => {
    expect(briefStory(rows, holiday)).toEqual({
      kicker: 'The holiday so far',
      headline: 'SanDisk is the only stock past the line.',
      lede: "On Base it trades 1.18% below Wall Street's last price. The other 3 sit within 0.62%.",
    })
  })

  it('names two or three, then counts', () => {
    const two = [row('SNDK', -0.0118), row('NVDA', 0.012), row('AMZN', 0.001)]
    expect(briefStory(two, holiday).headline).toBe('SanDisk and NVIDIA are past the line.')
    const many = ['SNDK', 'NVDA', 'MSFT', 'AAPL'].map((t) => row(t, 0.02))
    expect(briefStory(many, { ...holiday, phase: 'weekend' })).toMatchObject({ kicker: 'The weekend so far', headline: '4 stocks are past the line.' })
  })

  it('says so when nothing is past the line', () => {
    expect(briefStory([row('NVDA', -0.0062), row('AMZN', 0.0004)], { ...holiday, phase: 'after-close' })).toEqual({
      kicker: 'Tonight so far',
      headline: 'Nothing is past the line yet.',
      lede: "All 2 stocks sit within 0.62% of Wall Street's last price.",
    })
  })

  it('ignores thin pools and paused feeds for the headline', () => {
    const story = briefStory([row('SNDK', -0.02, { liquidity: 'thin', headline: false }), row('AMZN', 0.001)], holiday)
    expect(story.headline).toBe('Nothing is past the line yet.')
  })

  it('has a quiet story while Wall Street trades', () => {
    expect(briefStory(rows, open)).toEqual({
      kicker: 'Market open',
      headline: 'Wall Street is open.',
      lede: 'Base prices follow the live market until the close. The gaps open up after it.',
    })
  })
})

describe('oneToWatch', () => {
  it('is the biggest gap past the line, else the biggest gap', () => {
    expect(oneToWatch([row('NVDA', -0.0062), row('SNDK', -0.0118)])?.ticker).toBe('SNDK')
    expect(oneToWatch([row('NVDA', -0.0062), row('AMZN', 0.0004)])?.ticker).toBe('NVDA')
    expect(oneToWatch([row('NVDA', null, { status: 'paused' })])).toBeNull()
  })
})

describe('nextSteps', () => {
  it('lists the open, the call and the settlement in Eastern time', () => {
    expect(nextSteps(holiday, Date.UTC(2026, 10, 30, 0, 30), NOW)).toEqual([
      { when: 'Fri 9:30 AM', what: 'Wall Street opens for a short day, closing at 1:00 PM ET.' },
      { when: 'Sun 7:30 PM', what: "Every stock 1% or more from Wall Street's last price gets a call, onchain." },
      { when: 'Mon 9:30 AM', what: 'The open settles the calls. Anyone can check them.' },
    ])
  })

  it('skips the open when it comes after the call', () => {
    const weekend: Market = { ...holiday, phase: 'weekend', nextOpenMs: Date.UTC(2026, 10, 30, 14, 30), nextCloseMs: Date.UTC(2026, 10, 30, 21) }
    expect(nextSteps(weekend, Date.UTC(2026, 10, 30, 0, 30), Date.UTC(2026, 10, 28, 12)).map((s) => s.when)).toEqual(['Sun 7:30 PM', 'Mon 9:30 AM'])
  })

  it('settles at the real next session when the API gives it (a Tuesday after a Monday holiday)', () => {
    const weekend: Market = { ...holiday, phase: 'weekend', nextOpenMs: Date.UTC(2027, 0, 19, 14, 30), nextCloseMs: Date.UTC(2027, 0, 19, 21) }
    const steps = nextSteps(weekend, Date.UTC(2027, 0, 18, 0, 30), Date.UTC(2027, 0, 16, 12), Date.UTC(2027, 0, 19, 14, 30))
    expect(steps.map((s) => s.when)).toEqual(['Sun 7:30 PM', 'Tue 9:30 AM'])
  })
})

describe('gapBar', () => {
  it('grows left for gaps below Wall Street and right for gaps above, capped at 3%', () => {
    expect(gapBar(-0.0118)).toEqual({ left: 50 - 19.666666666666664, width: 19.666666666666664, dir: 'down' })
    expect(gapBar(0.015)).toEqual({ left: 50, width: 25, dir: 'up' })
    expect(gapBar(0.09)).toEqual({ left: 50, width: 50, dir: 'up' })
    expect(gapBar(0)).toEqual({ left: 50, width: 0, dir: 'up' })
  })
})

describe('countdownWords', () => {
  it('reads naturally at each scale', () => {
    expect(countdownWords((3 * 24 + 5) * 3_600_000 + 9 * 60_000)).toBe('in 3 days 5 hours')
    expect(countdownWords(24 * 3_600_000)).toBe('in 1 day')
    expect(countdownWords(4 * 3_600_000 + 10 * 60_000)).toBe('in 4 hours 10 minutes')
    expect(countdownWords(12 * 60_000)).toBe('in 12 minutes')
    expect(countdownWords(30_000)).toBe('now')
  })
})

describe('featurePaths', () => {
  it('puts the Base price and Wall Street\'s last price on one scale', () => {
    expect(featurePaths([10, 12], 14, 100, 100, 0)).toEqual({ pool: 'M0,100 L100,50', wallY: 0 })
    expect(featurePaths([10, 12], null, 100, 100, 0)).toEqual({ pool: 'M0,100 L100,0', wallY: null })
    expect(featurePaths([10], 14, 100, 100)).toEqual({ pool: '', wallY: null })
  })
})

describe('shortCountdown', () => {
  it('stays short at every scale', () => {
    expect(shortCountdown((78 * 60 + 50) * 60_000)).toBe('3d 6h')
    expect(shortCountdown((20 * 60 + 50) * 60_000)).toBe('20h 50m')
    expect(shortCountdown(12 * 60_000)).toBe('12m')
    expect(shortCountdown(0)).toBe('now')
  })
})
