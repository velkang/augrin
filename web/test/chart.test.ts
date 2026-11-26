import { describe, expect, it } from 'vitest'
import { feedFreezeIndex, gapArea, linePath, scaleSeries, sparkPath, trendTone } from '../src/lib/chart'

describe('sparkPath', () => {
  it('fits the values into the box, highest at the top', () => {
    expect(sparkPath([1, 2, 3], 100, 20)).toBe('M0,20 L50,10 L100,0')
  })
  it('draws a flat line in the middle for constant values, nothing for fewer than 2 points', () => {
    expect(sparkPath([5, 5], 10, 10)).toBe('M0,5 L10,5')
    expect(sparkPath([5], 10, 10)).toBe('')
    expect(sparkPath([], 10, 10)).toBe('')
  })
})

describe('trendTone', () => {
  it('follows the line itself: last value against the first', () => {
    expect(trendTone([1, 3, 2])).toBe('up')
    expect(trendTone([3, 1, 2])).toBe('down')
    expect(trendTone([2, 9, 2])).toBe('flat')
    expect(trendTone([])).toBe('flat')
  })
})

describe('scaleSeries', () => {
  const points = [
    { t: 0, pool: 100, feed: 98 },
    { t: 300, pool: null, feed: 98 },
    { t: 600, pool: 104, feed: null },
  ]
  it('shares one y-range for both lines, with padding', () => {
    const s = scaleSeries(points, 600, 300, 0.1)
    expect(s.min).toBeCloseTo(98 - 0.6, 6)
    expect(s.max).toBeCloseTo(104 + 0.6, 6)
    expect(s.x(0)).toBe(0)
    expect(s.x(600)).toBe(600)
    expect(s.y(s.max)).toBe(0)
    expect(s.y(s.min)).toBe(300)
  })
  it('handles one point and all-null input', () => {
    const one = scaleSeries([{ t: 5, pool: 10, feed: 10 }], 100, 50, 0.1)
    expect(one.x(5)).toBe(0)
    expect(Number.isFinite(one.y(10))).toBe(true)
    const none = scaleSeries([{ t: 5, pool: null, feed: null }], 100, 50, 0.1)
    expect(none.min).toBeLessThan(none.max)
  })
})

describe('linePath', () => {
  it('breaks the line at gaps', () => {
    const s = scaleSeries([{ t: 0, pool: 1, feed: 1 }, { t: 1, pool: 2, feed: 1 }, { t: 2, pool: 3, feed: 1 }], 2, 2, 0)
    const values = [{ t: 0, v: 1 }, { t: 1, v: null }, { t: 2, v: 3 }, { t: 3, v: 3 }]
    expect(linePath(values, s)).toBe('M0,2 M2,0 L3,0')
  })
})

describe('feedFreezeIndex', () => {
  const p = (t: number, pool: number | null, feed: number | null) => ({ t, pool, feed })
  it('finds where Wall Street\'s price stopped moving', () => {
    expect(feedFreezeIndex([p(0, 1, 10), p(1, 1, 11), p(2, 1, 12), p(3, 1, 12), p(4, 1, 12)])).toBe(2)
  })
  it('is null while the feed is still moving, or with too little data', () => {
    expect(feedFreezeIndex([p(0, 1, 10), p(1, 1, 11), p(2, 1, 12)])).toBeNull()
    expect(feedFreezeIndex([p(0, 1, 10), p(1, 1, 10)])).toBeNull()
    expect(feedFreezeIndex([p(0, 1, 10), p(1, 1, 11), p(2, 1, null)])).toBeNull()
  })
})

describe('gapArea', () => {
  it('outlines the Base price forward and Wall Street\'s price back', () => {
    const pts = [{ t: 0, pool: 10, feed: 10 }, { t: 1, pool: 9, feed: 10 }, { t: 2, pool: 8, feed: 10 }]
    const scale = scaleSeries(pts, 100, 100, 0)
    expect(gapArea(pts, 1, scale)).toBe('50,50 100,100 100,0 50,0')
    expect(gapArea(pts, 2, scale)).toBe('')
  })
})
