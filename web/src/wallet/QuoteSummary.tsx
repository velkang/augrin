import { formatUnits, quoteRows } from '../lib/trade'
import type { TradeQuote } from '../lib/types'

/** Impact above this is shown as a caution (the API refuses above 3%). */
const IMPACT_CAUTION = 0.01

/**
 * Chunked (Miller's law): the one number that matters first and large, price and impact on one line, the rest
 * (fees, minimum, route) behind Details (Tesler's law: the complexity is there, not in the way).
 */
export function QuoteSummary({ quote, loading }: { readonly quote: TradeQuote | null; readonly loading: boolean }) {
  if (!quote) {
    return loading ? <div className="quote quote-loading" aria-busy="true" aria-label="Getting the best price" /> : null
  }
  const buy = quote.side === 'buy'
  const receive = buy ? `${formatUnits(quote.buyAmount, 8, 6)} ${quote.symbol}` : `${formatUnits(quote.buyAmount, 6, 2)} USDC`
  const caution = quote.priceImpact > IMPACT_CAUTION
  return (
    <section className={`quote${loading ? ' quote-stale' : ''}`} aria-live="polite" aria-label="Quote">
      <p className="quote-label muted">You get about</p>
      <p className="quote-main num">{receive}</p>
      <p className="quote-line num">
        ${quote.executionPrice.toFixed(2)} per share ·{' '}
        <span className={caution ? 'tone-caution' : undefined}>
          {(quote.priceImpact * 100).toFixed(2)}% price impact{caution ? ' (high)' : ''}
        </span>
      </p>
      <details className="quote-details">
        <summary>Details</summary>
        <dl className="trade-rows">
          {quoteRows(quote).slice(2).map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd className="num">{row.value}</dd>
            </div>
          ))}
        </dl>
        {quote.approval && <p className="trade-note muted">Includes a one-time approval of exactly this amount for the 0x router.</p>}
      </details>
    </section>
  )
}
