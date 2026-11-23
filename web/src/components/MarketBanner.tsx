import { useNow } from '../hooks/use-now'
import { marketBanner } from '../lib/format'
import type { Market } from '../lib/types'

export function MarketBanner({ market }: { readonly market: Market }) {
  const now = useNow(15_000)
  return (
    <p className={`banner ${market.open ? 'banner-open' : 'banner-closed'}`} role="status">
      <span className="banner-dot" aria-hidden="true" />
      {marketBanner(market, now)}
    </p>
  )
}
