import { companyOf, featurePaths, nextSteps } from '../../lib/brief'
import { formatPrice } from '../../lib/format'
import { tickerHref } from '../../lib/route'
import type { BoardRow, Market } from '../../lib/types'
import { Link } from '../Link'

const W = 720
const H = 200

function headlineOf(row: BoardRow): string {
  const gap = row.gap ?? 0
  const pct = `${(Math.abs(gap) * 100).toFixed(2)}%`
  return `${companyOf(row.ticker)}, ${pct} ${gap < 0 ? 'below' : 'above'} Wall Street.`
}

interface WatchProps {
  readonly row: BoardRow
  readonly market: Market
  readonly nextCallMs: number
  readonly nextSettleMs?: number
  readonly nowMs: number
}

/** The featured stock (biggest gap) beside the timeline of what happens next, ending in the one strong action. */
export function Watch({ row, market, nextCallMs, nextSettleMs, nowMs }: WatchProps) {
  const { pool, wallY } = featurePaths(row.spark, row.feedPrice, W, H)
  const name = companyOf(row.ticker)
  return (
    <section className="section feature" aria-labelledby="watch-title">
      <div>
        <p className="kicker">{row.headline ? 'The one to watch' : 'The biggest gap'}</p>
        <h2 id="watch-title">{headlineOf(row)}</h2>
        {pool && (
          <svg className="feature-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${name} on Base over the last two days, against Wall Street's last price`}>
            {wallY !== null && <line x1="0" x2={W} y1={wallY} y2={wallY} stroke="#9a5b12" strokeWidth="1.2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />}
            <path d={pool} fill="none" stroke="#16140f" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        <p className="feature-axis num">
          <span>Last 48 hours on Base</span>
          <span className="wall">- - Wall Street's last price {formatPrice(row.feedPrice)}</span>
          <span>Now {formatPrice(row.poolPrice)}</span>
        </p>
      </div>
      <div>
        <p className="kicker">What happens next</p>
        <ol className="steps">
          {nextSteps(market, nextCallMs, nowMs, nextSettleMs).map((step) => (
            <li key={step.when}>
              <strong>{step.when}</strong>
              <span>{step.what}</span>
            </li>
          ))}
        </ol>
        <Link href={tickerHref(row.ticker)} className="cta">
          <span>Trade {name} on Base</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  )
}
