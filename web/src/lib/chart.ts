/** SVG path math for sparklines and the ticker chart. No chart library: small and fast on phones. */

export interface SeriesPoint {
  readonly t: number
  readonly pool: number | null
  readonly feed: number | null
}

export interface Scale {
  readonly min: number
  readonly max: number
  readonly x: (t: number) => number
  readonly y: (v: number) => number
}

const round = (n: number): number => Math.round(n * 100) / 100

/** A sparkline's colour comes from its own trend, not from the gap. */
export function trendTone(values: readonly number[]): 'up' | 'down' | 'flat' {
  const first = values[0]
  const last = values.at(-1)
  if (first === undefined || last === undefined || first === last) return 'flat'
  return last > first ? 'up' : 'down'
}

export function sparkPath(values: readonly number[], width: number, height: number): string {
  if (values.length < 2) return ''
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const step = width / (values.length - 1)
  const y = (v: number) => (span === 0 ? height / 2 : height - ((v - min) / span) * height)
  return values.map((v, i) => `${i === 0 ? 'M' : 'L'}${round(i * step)},${round(y(v))}`).join(' ')
}

function rangeOf(values: readonly number[], padFraction: number): { min: number; max: number } {
  if (values.length === 0) return { min: 0, max: 1 }
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const pad = hi === lo ? Math.max(Math.abs(hi) * 0.01, 1) : (hi - lo) * padFraction
  return { min: lo - pad, max: hi + pad }
}

/** One y-range for the pool and feed lines, so they can be compared. */
export function scaleSeries(points: readonly SeriesPoint[], width: number, height: number, padFraction: number): Scale {
  const values = points.flatMap((p) => [p.pool, p.feed]).filter((v): v is number => v !== null)
  const { min, max } = rangeOf(values, padFraction)
  const t0 = points[0]?.t ?? 0
  const tSpan = (points.at(-1)?.t ?? t0) - t0
  return {
    min,
    max,
    x: (t) => (tSpan === 0 ? 0 : round(((t - t0) / tSpan) * width)),
    y: (v) => round(height - ((v - min) / (max - min)) * height),
  }
}

/** A line that lifts the pen over missing values. */
export function linePath(values: readonly { t: number; v: number | null }[], scale: Scale): string {
  const parts = values.map((p, i) => {
    if (p.v === null) return null
    const previous = values[i - 1]
    const command = i === 0 || previous?.v === null ? 'M' : 'L'
    return `${command}${scale.x(p.t)},${scale.y(p.v)}`
  })
  return parts.filter((p): p is string => p !== null).join(' ')
}

/**
 * Index of the last point where Wall Street's price (the feed) changed, if it then stayed flat to the end: the moment
 * Wall Street stopped trading. null while the feed is still moving at the last point.
 */
export function feedFreezeIndex(points: readonly SeriesPoint[]): number | null {
  const feeds = points.map((p) => p.feed)
  const last = feeds.at(-1)
  if (last === null || last === undefined || points.length < 3) return null
  let i = feeds.length - 1
  while (i > 0 && feeds[i - 1] === last) i--
  return i < feeds.length - 2 ? i : null
}

/** Polygon between the Base price and the frozen Wall Street price, from the freeze to the end: the gap. */
export function gapArea(points: readonly SeriesPoint[], from: number, scale: Scale): string {
  const tail = points.slice(from).filter((p) => p.pool !== null && p.feed !== null)
  if (tail.length < 2) return ''
  const top = tail.map((p) => `${scale.x(p.t)},${scale.y(p.pool as number)}`)
  const bottom = [...tail].reverse().map((p) => `${scale.x(p.t)},${scale.y(p.feed as number)}`)
  return [...top, ...bottom].join(' ')
}
