import { linePath, scaleSeries } from '../lib/chart'
import { formatPrice, type Tone } from '../lib/format'
import type { HistoryPoint } from '../lib/types'

const WIDTH = 640
const HEIGHT = 220

const timeLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' })

interface PriceChartProps {
  readonly history: readonly HistoryPoint[]
  readonly tone: Tone
}

/** Base pool price (solid) against the Chainlink price (dashed), on one scale. */
export function PriceChart({ history, tone }: PriceChartProps) {
  if (history.length < 2) return <p className="chart-empty muted">Not enough recorded prices for a chart yet.</p>
  const scale = scaleSeries(history, WIDTH, HEIGHT, 0.08)
  const pool = linePath(history.map((p) => ({ t: p.t, v: p.pool })), scale)
  const feed = linePath(history.map((p) => ({ t: p.t, v: p.feed })), scale)
  const first = history[0].t * 1000
  const last = (history.at(-1)?.t ?? history[0].t) * 1000
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label="Base price and last oracle price since the last session">
        <path className="chart-feed" d={feed} fill="none" vectorEffect="non-scaling-stroke" />
        <path className={`chart-pool chart-${tone}`} d={pool} fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="chart-axis muted num">
        <span>{timeLabel.format(first)} ET</span>
        <span>
          {formatPrice(scale.min)} – {formatPrice(scale.max)}
        </span>
        <span>{timeLabel.format(last)} ET</span>
      </figcaption>
      <p className="chart-legend muted">
        <span className={`legend-line legend-${tone}`} aria-hidden="true" /> Base price
        <span className="legend-line legend-feed" aria-hidden="true" /> Oracle price
      </p>
    </figure>
  )
}
