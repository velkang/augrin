import { companyOf, countdownWords, etLabel } from '../../lib/brief'
import type { BoardRow, Market } from '../../lib/types'

const METER_MAX = 0.02 // the meter runs from 0 to 2%
const CALL_LINE = 0.01
const NEWS_LINE = 0.015
const at = (x: number) => `${(Math.min(x, METER_MAX) / METER_MAX) * 100}%`
const pct = (x: number) => `${(Math.abs(x) * 100).toFixed(2)}%`

function verdict(row: BoardRow, market: Market): string {
  const gap = Math.abs(row.gap ?? 0)
  if (market.open) return 'Wall Street is open, so Base follows the live price and the gap stays small.'
  if (gap >= NEWS_LINE) return `At ${pct(gap)} it is past the call line, and Augrin checks the news for a reason.`
  if (gap >= CALL_LINE) return `At ${pct(gap)} it is past the 1% call line. Augrin checks the news once a gap passes 1.5%.`
  return `At ${pct(gap)} it is inside the noise. Gaps under 1% usually mean nothing at the open.`
}

/** How far the gap is, against the two lines that matter: the 1% call line and the 1.5% news check. */
export function Standing({ row, market }: { readonly row: BoardRow; readonly market: Market }) {
  if (row.status !== 'ok' || row.gap === null) return null
  const tone = row.gap < 0 ? 'var(--down)' : 'var(--up)'
  return (
    <section className="panel" aria-labelledby="standing-title">
      <h2 id="standing-title">Where it stands</h2>
      <p>{verdict(row, market)}</p>
      <div className="meter" aria-hidden="true">
        <span className="meter-fill" style={{ width: at(Math.abs(row.gap)), background: tone }} />
        <span className="meter-mark" style={{ left: at(CALL_LINE), background: 'var(--accent)' }} />
        <span className="meter-mark" style={{ left: at(NEWS_LINE), background: 'var(--muted)' }} />
      </div>
      <div className="meter-scale" aria-hidden="true">
        <span style={{ left: '0%', transform: 'none' }}>0%</span>
        <span style={{ left: at(CALL_LINE) }}>1% call line</span>
        <span style={{ left: at(NEWS_LINE) }}>1.5% news</span>
        <span style={{ left: '100%', transform: 'translateX(-100%)' }}>2%</span>
      </div>
    </section>
  )
}

/** Before a call exists: the rule for this stock in plain words, and when it runs. */
export function CallRule({ row, nextCallMs, nowMs }: { readonly row: BoardRow; readonly nextCallMs: number; readonly nowMs: number }) {
  const name = companyOf(row.ticker)
  const below = (row.gap ?? 0) < 0
  return (
    <section className="panel" aria-labelledby="rule-title">
      <h2 id="rule-title">This weekend's call</h2>
      <p>
        If {name} is still 1% or more {below ? 'below' : 'above'} Wall Street's last price at <strong>{etLabel(nextCallMs)} ET</strong>, Augrin
        calls it <strong className={below ? 'tone-down' : 'tone-up'}>{below ? 'down' : 'up'}</strong> for the next open, onchain.
      </p>
      <p className="muted">{countdownWords(nextCallMs - nowMs)}. Settled by anyone from Chainlink's first price after the open.</p>
    </section>
  )
}
