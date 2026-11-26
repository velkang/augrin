import { basescanTx } from '../lib/calls'
import { formatUnits } from '../lib/trade'
import type { TradeQuote } from '../lib/types'

/** Peak-end rule: the end of a trade is a clear, calm success with what you got and where to see it. */
export function TradeDone({ quote, txHash, onNew }: { readonly quote: TradeQuote; readonly txHash: string | null; readonly onNew: () => void }) {
  const got = quote.side === 'buy' ? `${formatUnits(quote.buyAmount, 8, 6)} ${quote.symbol}` : `${formatUnits(quote.buyAmount, 6, 2)} USDC`
  const link = txHash ? basescanTx(txHash) : null
  return (
    <div className="trade-done" role="status">
      <p className="trade-done-check" aria-hidden="true">✓</p>
      <p className="trade-done-title">Done. About {got} is in your wallet.</p>
      <p className="trade-done-links">
        {link && (
          <a href={link} target="_blank" rel="noreferrer">
            View on Basescan
          </a>
        )}
        <button type="button" className="link-button" onClick={onNew}>
          New trade
        </button>
      </p>
    </div>
  )
}

/** Sent but not confirmed yet: never invite a second trade from here. */
export function TradePending({ onCheck }: { readonly onCheck: () => void }) {
  return (
    <div className="trade-note" role="status">
      <p>Sent. Base usually confirms in a few seconds. If this takes more than a couple of minutes, check your wallet's activity before trading again.</p>
      <button type="button" className="link-button" onClick={onCheck}>
        I've checked my wallet, start over
      </button>
    </div>
  )
}
