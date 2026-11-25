import { GapPill } from '../components/GapPill'
import { Link } from '../components/Link'
import { MarketBanner } from '../components/MarketBanner'
import { PriceChart } from '../components/PriceChart'
import { ExplanationCard } from '../components/ExplanationCard'
import { CallCard, PreOpenCard } from '../components/CallCard'
import { TradeCard } from '../components/TradeCard'
import { useNow } from '../hooks/use-now'
import { usePolling } from '../hooks/use-polling'
import { formatGap, formatPrice, formatUsdCompact } from '../lib/format'
import type { BoardRow, OnchainGap, TickerPage as TickerData } from '../lib/types'

const REFRESH_MS = 60_000

function gapSentence(row: BoardRow): string {
  if (row.status === 'paused') return 'The oracle is paused for a corporate action, so there is no gap to show.'
  if (row.gap === null) return row.note ?? 'No price right now.'
  const { text } = formatGap(row.gap)
  const side = row.gap >= 0 ? 'above' : 'below'
  return `${text} ${side} the last oracle price ${formatPrice(row.feedPrice)} · ${row.oracleLabel.replace('last oracle price · ', '')}`
}

interface FactsProps {
  readonly row: BoardRow
  readonly onchain: OnchainGap | null
  readonly callLog: string
  readonly ticker: string
  readonly volumeCoverage: number
}

function Facts({ row, onchain, callLog, ticker, volumeCoverage }: FactsProps) {
  const volume = row.volume24hUsd === null ? `Recording · ${Math.round(volumeCoverage * 100)}% of a day` : formatUsdCompact(row.volume24hUsd)
  return (
    <dl className="facts">
      <div>
        <dt>24 h volume</dt>
        <dd className="num">{volume}</dd>
      </div>
      <div>
        <dt>Pool depth</dt>
        <dd className="num">{formatUsdCompact(row.depthUsd)}</dd>
      </div>
      <div>
        <dt>Multiplier</dt>
        <dd className="num">{row.multiplier === null ? '—' : `${row.multiplier.toFixed(4)}×`}</dd>
      </div>
      <div>
        <dt>Onchain gap (30-min average)</dt>
        <dd className="num">
          {onchain ? <GapPill gap={onchain.paused ? null : onchain.gap} /> : '—'}{' '}
          <a href={`https://basescan.org/address/${callLog}#readContract`} target="_blank" rel="noreferrer">
            gap("{ticker}") on Basescan
          </a>
        </dd>
      </div>
    </dl>
  )
}

export function TickerPage({ ticker }: { readonly ticker: string }) {
  const { data, error } = usePolling<TickerData>(`/api/tickers/${encodeURIComponent(ticker)}`, REFRESH_MS)
  const row = data?.row ?? null
  const nowMs = useNow(60_000)
  return (
    <>
      <p className="back">
        <Link href="/">← All stocks</Link>
      </p>
      {error && !data && <p className="error" role="alert">{error}</p>}
      {!data && !error && <div className="ticker-skeleton" aria-busy="true" aria-label="Loading" />}
      {data && (
        <article className="ticker">
          <header>
            <p className="muted">{data.symbol} · Coinbase stock token on Base</p>
            <h1 className="ticker-price num">
              <span className="ticker-name">{data.ticker}</span> {formatPrice(row?.poolPrice ?? null)}
            </h1>
            {row && (
              <p className={`ticker-gap tone-${formatGap(row.gap).tone}`}>
                {gapSentence(row)}
              </p>
            )}
            <MarketBanner market={data.market} />
          </header>
          <CallCard call={data.call ?? null} nowMs={nowMs} />
          <PreOpenCard read={data.preOpen ?? null} />
          <PriceChart history={data.history} tone={formatGap(row?.gap ?? null).tone} />
          <ExplanationCard ticker={data.ticker} />
          <TradeCard ticker={data.ticker} symbol={data.symbol} />
          {row && <Facts row={row} onchain={data.onchain} callLog={data.callLog} ticker={data.ticker} volumeCoverage={data.volumeCoverage} />}
          {error && <p className="error" role="alert">Showing the last prices we have. {error}</p>}
        </article>
      )}
    </>
  )
}
