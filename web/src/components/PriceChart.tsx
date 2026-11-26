import { feedFreezeIndex, gapArea, linePath, scaleSeries } from '../lib/chart'
import { formatPrice } from '../lib/format'
import type { HistoryPoint } from '../lib/types'

const WIDTH = 720
const HEIGHT = 240

const timeLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' })
const at = (t: number) => timeLabel.format(t * 1000).replace(/ /g, ' ')

/**
 * Base price (ink) against Wall Street's price (dashed), on one scale. When Wall Street stops trading, its line goes
 * flat: that moment is marked, and the gap after it is shaded.
 */
export function PriceChart({ history, gap }: { readonly history: readonly HistoryPoint[]; readonly gap: number | null }) {
  if (history.length < 2) return <p className="chart-empty muted">Not enough recorded prices for a chart yet.</p>
  const scale = scaleSeries(history, WIDTH, HEIGHT, 0.08)
  const pool = linePath(history.map((p) => ({ t: p.t, v: p.pool })), scale)
  const feed = linePath(history.map((p) => ({ t: p.t, v: p.feed })), scale)
  const freeze = feedFreezeIndex(history)
  const freezeX = freeze === null ? null : scale.x(history[freeze].t)
  const area = freeze === null ? '' : gapArea(history, freeze, scale)
  const first = history[0].t
  const last = history.at(-1)?.t ?? first
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label="Base price and Wall Street's price since the last session opened">
        {area && <polygon className={`chart-gap${(gap ?? 0) > 0 ? ' up' : ''}`} points={area} />}
        <path className="chart-feed" d={feed} fill="none" vectorEffect="non-scaling-stroke" />
        <path className="chart-pool" d={pool} fill="none" vectorEffect="non-scaling-stroke" />
        {freezeX !== null && <line className="chart-mark" x1={freezeX} x2={freezeX} y1="0" y2={HEIGHT} vectorEffect="non-scaling-stroke" />}
      </svg>
      <figcaption className="chart-axis muted num">
        <span>{at(first)} ET</span>
        {freeze !== null && <span className="mark">Wall Street's last price · {at(history[freeze].t)}</span>}
        <span>{at(last)} ET</span>
      </figcaption>
      <p className="chart-legend muted">
        <span><span className="legend-line" aria-hidden="true" />Base price</span>
        <span><span className="legend-line legend-feed" aria-hidden="true" />Wall Street's price</span>
        {area && <span><span className="legend-gap" aria-hidden="true" />The gap</span>}
        <span className="num">
          {formatPrice(scale.min)} – {formatPrice(scale.max)}
        </span>
      </p>
    </figure>
  )
}
