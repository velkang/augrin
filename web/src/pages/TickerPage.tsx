import { Dateline } from '../components/brief/Dateline'
import { Link } from '../components/Link'
import { PriceChart } from '../components/PriceChart'
import { ExplanationCard } from '../components/ExplanationCard'
import { CallCard, PreOpenCard } from '../components/CallCard'
import { TradeCard } from '../components/TradeCard'
import { ShareButton } from '../components/ShareButton'
import { YourCall } from '../components/calls/YourCall'
import { CallRule, Standing } from '../components/ticker/Standing'
import { useNow } from '../hooks/use-now'
import { usePolling } from '../hooks/use-polling'
import { companyOf } from '../lib/brief'
import { isRecentCall } from '../lib/calls'
import { formatPrice, formatUsdCompact } from '../lib/format'
import type { BoardRow, OnchainGap, TickerPage as TickerData } from '../lib/types'

const REFRESH_MS = 60_000

const signed = (gap: number) => `${gap > 0 ? '+' : gap < 0 ? '−' : ''}${(Math.abs(gap) * 100).toFixed(2)}%`

function sentence(row: BoardRow): string {
  if (row.status === 'paused') return 'The oracle is paused for a corporate action, so there is no gap to show.'
  if (row.gap === null) return row.note ?? 'No price right now.'
  const when = row.oracleLabel.replace('last oracle price · ', '')
  return `${row.gap < 0 ? 'Below' : 'Above'} Wall Street's last price, ${formatPrice(row.feedPrice)} (${when}).`
}

interface FactsProps {
  readonly row: BoardRow
  readonly onchain: OnchainGap | null
  readonly callLog: string
  readonly ticker: string
  readonly volumeCoverage: number
}

function Facts({ row, onchain, callLog, ticker, volumeCoverage }: FactsProps) {
  const volume = row.volume24hUsd === null ? `Recording · ${Math.round(volumeCoverage * 100)}%` : formatUsdCompact(row.volume24hUsd)
  return (
    <dl className="facts">
      <div>
        <dt>24h volume on Base</dt>
        <dd className="num">{volume}</dd>
      </div>
      <div>
        <dt>Pool depth</dt>
        <dd className="num">{formatUsdCompact(row.depthUsd)}</dd>
      </div>
      <div>
        <dt>Split adjustment</dt>
        <dd className="num">{row.multiplier === null ? '—' : `${Number(row.multiplier.toFixed(4))}×`}</dd>
      </div>
      <div>
        <dt>Onchain gap, 30-min average</dt>
        <dd className="num">
          {onchain && !onchain.paused ? signed(onchain.gap) : '—'}
          <a href={`https://basescan.org/address/${callLog}#readContract`} target="_blank" rel="noreferrer">
            Verify gap("{ticker}") on Basescan
          </a>
        </dd>
      </div>
    </dl>
  )
}

function Hero({ data }: { readonly data: TickerData }) {
  const row = data.row
  return (
    <header className="ticker-hero">
      <p className="kicker">
        {data.ticker} · {data.symbol} on Base
      </p>
      <h1>{companyOf(data.ticker)}</h1>
      <p className="ticker-quote">
        <span className="ticker-price num">{formatPrice(row?.poolPrice ?? null)}</span>
        {row?.gap != null && row.status === 'ok' && (
          <span className={`ticker-gap num tone-${row.gap < 0 ? 'down' : 'up'}`}>{signed(row.gap)}</span>
        )}
      </p>
      {row && <p className="ticker-sentence">{sentence(row)}</p>}
      {row?.gap != null && row.status === 'ok' && (
        <p className="share-row">
          <ShareButton
            request={{ kind: 'stock', ticker: data.ticker }}
            text={`${companyOf(data.ticker)} is ${signed(row.gap)} against Wall Street's last price on Base.`}
          />
        </p>
      )}
    </header>
  )
}

/** One stock, told like the brief: the price and its gap, the chart, where it stands, and the trade. */
export function TickerPage({ ticker }: { readonly ticker: string }) {
  const { data, error } = usePolling<TickerData>(`/api/tickers/${encodeURIComponent(ticker)}`, REFRESH_MS)
  const nowMs = useNow(60_000)
  const row = data?.row ?? null
  const hasCall = !!data?.call && isRecentCall(data.call, nowMs)
  return (
    <>
      <p className="back">
        <Link href="/">← The brief</Link>
      </p>
      {error && !data && <p className="error" role="alert">{error}</p>}
      {!data && !error && <div className="skeleton skeleton-hero" aria-busy="true" aria-label="Loading" />}
      {data && (
        <article>
          <Dateline market={data.market} nowMs={nowMs} />
          <Hero data={data} />
          <div className="ticker-grid">
            <div>
              <PriceChart history={data.history} gap={row?.gap ?? null} />
              {row && <Standing row={row} market={data.market} />}
              <ExplanationCard ticker={data.ticker} />
              {row && <Facts row={row} onchain={data.onchain} callLog={data.callLog} ticker={data.ticker} volumeCoverage={data.volumeCoverage} />}
            </div>
            <div>
              <TradeCard ticker={data.ticker} symbol={data.symbol} />
              {hasCall ? <CallCard call={data.call ?? null} nowMs={nowMs} /> : row && !data.market.open && <CallRule row={row} nextCallMs={data.nextCallMs} nowMs={nowMs} />}
              <YourCall ticker={data.ticker} market={data.market} onchain={data.onchain} nowMs={nowMs} />
              <PreOpenCard read={data.preOpen ?? null} />
            </div>
          </div>
          {error && <p className="error" role="alert">Showing the last prices we have. {error}</p>}
        </article>
      )}
    </>
  )
}
