import { companyOf, GAP_SCALE, gapBar } from '../../lib/brief'
import { formatPrice } from '../../lib/format'
import { tickerHref } from '../../lib/route'
import type { BoardRow } from '../../lib/types'
import { Link } from '../Link'

const LINE = 0.01 // the 1% call line
const linePct = (side: -1 | 1) => 50 + side * (LINE / GAP_SCALE) * 50
const signed = (gap: number) => `${gap > 0 ? '+' : gap < 0 ? '−' : ''}${(Math.abs(gap) * 100).toFixed(2)}%`

function Row({ row }: { readonly row: BoardRow }) {
  const live = row.status === 'ok' && row.gap !== null
  const bar = live ? gapBar(row.gap ?? 0) : null
  const label = live
    ? `${companyOf(row.ticker)}: ${signed(row.gap ?? 0)} against Wall Street's last price`
    : `${companyOf(row.ticker)}: ${row.status === 'paused' ? 'oracle paused' : 'no price right now'}`
  return (
    <li className={`gap-row${live ? '' : ' paused'}`}>
      <Link href={tickerHref(row.ticker)} ariaLabel={label}>
        <span className="gap-name">
          <strong>{companyOf(row.ticker)}</strong>
          <span>{row.ticker}</span>
        </span>
        <span className="gap-track" aria-hidden="true">
          <span className="gap-line" style={{ left: `${linePct(-1)}%` }} />
          <span className="gap-line" style={{ left: `${linePct(1)}%` }} />
          {bar && <span className={`gap-bar ${bar.dir}${row.headline ? ' past' : ''}`} style={{ left: `${bar.left}%`, width: `${bar.width}%` }} />}
        </span>
        <span className={`gap-value num${live ? ` tone-${(row.gap ?? 0) < 0 ? 'down' : 'up'}` : ''}`}>
          {live ? signed(row.gap ?? 0) : row.status === 'paused' ? 'Paused' : '—'}
        </span>
        <span className="gap-price num">{formatPrice(row.poolPrice)}</span>
      </Link>
    </li>
  )
}

/** The board: every stock's gap on one diverging scale, the 1% call line dashed. Only stocks past the line are in full colour. */
export function GapChart({ rows }: { readonly rows: readonly BoardRow[] }) {
  return (
    <section className="section" aria-labelledby="gaps-title">
      <div className="section-head">
        <h2 id="gaps-title">Base price vs Wall Street's last price</h2>
        <span className="muted">Dashed lines: the 1% call line</span>
      </div>
      <ul className="gaps">
        {rows.map((row) => (
          <Row key={row.ticker} row={row} />
        ))}
      </ul>
      <div className="gap-scale" aria-hidden="true">
        <span />
        <span>
          <span>3% below</span>
          <span>level</span>
          <span>3% above</span>
        </span>
        <span style={{ textAlign: 'right' }}>gap</span>
        <span className="gap-price">on Base</span>
      </div>
    </section>
  )
}
