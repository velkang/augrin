import { lazy, Suspense, useState } from 'react'

const TradeSheet = lazy(() => import('../wallet/TradeSheet'))

/** "Trade" on the ticker page. The wallet code loads only when someone opens it. */
export function TradeCard({ ticker, symbol }: { readonly ticker: string; readonly symbol: string }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="trade" aria-labelledby="trade-title">
      <h2 id="trade-title">Trade {symbol}</h2>
      {!open && (
        <button type="button" className="button button-primary" onClick={() => setOpen(true)}>
          Buy or sell on Base
        </button>
      )}
      {open && (
        <Suspense fallback={<p className="muted" aria-busy="true">Loading the trade sheet…</p>}>
          <TradeSheet ticker={ticker} symbol={symbol} />
        </Suspense>
      )}
    </section>
  )
}
