import { lazy, Suspense, useEffect, useState } from 'react'
import { readEligibility, writeEligibility, type Eligibility } from '../lib/eligibility'
import { Onboarding } from './Onboarding'

const loadSheet = () => import('../wallet/TradeSheet')
const TradeSheet = lazy(loadSheet)

/**
 * Trade on the ticker page. First tap: a two-step onboarding asks once whether you're a US person. After that the
 * sheet opens straight away (its code is fetched in the background as soon as you're eligible: Doherty threshold).
 */
export function TradeCard({ ticker, symbol }: { readonly ticker: string; readonly symbol: string }) {
  const [eligibility, setEligibility] = useState<Eligibility | null>(readEligibility)
  const [onboarding, setOnboarding] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (eligibility === 'outside-us') void loadSheet()
  }, [eligibility])

  const choose = (choice: Eligibility | null) => {
    writeEligibility(choice)
    setEligibility(choice)
    setOnboarding(false)
    setOpen(choice === 'outside-us')
  }

  const start = () => (eligibility === 'outside-us' ? setOpen(true) : setOnboarding(true))

  return (
    <section className="trade" aria-labelledby="trade-title">
      <h2 id="trade-title">Trade {symbol}</h2>
      {eligibility === 'us-person' ? (
        <p className="muted">
          Coinbase stock tokens aren't offered to US persons, so trading is off. Prices, calls and explanations are all still here.{' '}
          <button type="button" className="link-button" onClick={() => choose(null)}>
            Not a US person?
          </button>
        </p>
      ) : open ? (
        <Suspense fallback={<div className="quote quote-loading" aria-busy="true" aria-label="Loading the trade sheet" />}>
          <TradeSheet ticker={ticker} symbol={symbol} />
        </Suspense>
      ) : (
        <button type="button" className="button button-primary button-wide" onClick={start}>
          Buy or sell {symbol}
        </button>
      )}
      {onboarding && <Onboarding onDone={choose} onClose={() => setOnboarding(false)} />}
    </section>
  )
}
