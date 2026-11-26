import { companyOf } from '../../lib/brief'
import { formatPrice } from '../../lib/format'
import { tickerHref } from '../../lib/route'
import type { BoardRow, TickerPage } from '../../lib/types'
import { usePolling } from '../../hooks/use-polling'
import { Link } from '../Link'
import { PriceChart } from '../PriceChart'
import { TradeCard, type TradeRequest } from '../TradeCard'

const signed = (gap: number) => `${gap > 0 ? '+' : gap < 0 ? '−' : ''}${(Math.abs(gap) * 100).toFixed(2)}%`

function callText(row: BoardRow): string {
  if (row.status !== 'ok' || row.gap === null) return '—'
  if (!row.headline) return 'None (under 1%)'
  return row.gap < 0 ? 'Down' : 'Up'
}

/** The selected stock: price and gap, its chart, the facts that decide a call, and the order ticket. */
export function SidePanel({ row, request }: { readonly row: BoardRow; readonly request: TradeRequest | null }) {
  const { data } = usePolling<TickerPage>(`/api/tickers/${encodeURIComponent(row.ticker)}`, 60_000)
  const gap = row.status === 'ok' ? row.gap : null
  return (
    <aside className="side-panel" aria-labelledby="selected-title">
      <section className="side-head">
        <p className="kicker">{row.headline ? 'Selected · past the line' : 'Selected'}</p>
        <h2 id="selected-title">
          <Link href={tickerHref(row.ticker)}>{companyOf(row.ticker)}</Link>
        </h2>
        <p className="side-quote">
          <span className="num">{formatPrice(row.poolPrice)}</span>
          {gap !== null && <span className={`num tone-${gap < 0 ? 'down' : 'up'}`}>{signed(gap)}</span>}
        </p>
        <p className="muted">
          {gap === null ? row.note ?? 'No gap right now.' : `${gap < 0 ? 'Below' : 'Above'} Wall Street's ${formatPrice(row.feedPrice)}`}
        </p>
      </section>
      {data ? <PriceChart history={data.history} gap={gap} /> : <div className="skeleton side-chart" aria-busy="true" aria-label="Loading chart" />}
      <dl className="side-facts">
        <div>
          <dt>Onchain gap, 30 min</dt>
          <dd className="num">{data?.onchain && !data.onchain.paused ? signed(data.onchain.gap) : '—'}</dd>
        </div>
        <div>
          <dt>News check from</dt>
          <dd className="num">1.50%</dd>
        </div>
        <div>
          <dt>If still past 1% Sunday</dt>
          <dd className={gap !== null && row.headline ? `tone-${gap < 0 ? 'down' : 'up'}` : undefined}>Call: {callText(row)}</dd>
        </div>
        <div>
          <dt>Split adjustment</dt>
          <dd className="num">{row.multiplier === null ? '—' : `${Number(row.multiplier.toFixed(4))}×`}</dd>
        </div>
      </dl>
      <TradeCard key={row.ticker} ticker={row.ticker} symbol={row.symbol} title="Order" request={request} />
    </aside>
  )
}
