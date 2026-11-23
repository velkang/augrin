import { BoardRowView } from '../components/BoardRowView'
import { MarketBanner } from '../components/MarketBanner'
import { usePolling } from '../hooks/use-polling'
import type { Board } from '../lib/types'

const REFRESH_MS = 30_000
const SKELETON_ROWS = 10

function Skeleton() {
  return (
    <ul className="rows" aria-busy="true" aria-label="Loading prices">
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <li key={i} className="row row-skeleton" />
      ))}
    </ul>
  )
}

export function BoardPage() {
  const { data, error } = usePolling<Board>('/api/board', REFRESH_MS)
  const marketOpen = data?.market.open ?? false
  return (
    <>
      <header className="hero">
        <h1>Which way will Wall Street open?</h1>
        <p className="muted">
          Coinbase stock tokens trade on Base around the clock. When Wall Street is closed, their price against the last oracle price
          shows where the market is leaning.
        </p>
        {data && <MarketBanner market={data.market} />}
      </header>
      {error && <p className="error" role="alert">{data ? `Showing the last prices we have. ${error}` : error}</p>}
      {!data && !error && <Skeleton />}
      {data && data.rows.length === 0 && <p className="muted">No prices recorded yet.</p>}
      {data && data.rows.length > 0 && (
        <>
          {marketOpen && <p className="quiet">Market open: the oracle is live, so the gap is small. The board lights up after the close.</p>}
          <ul className="rows">
            {data.rows.map((row) => (
              <BoardRowView key={row.ticker} row={row} marketOpen={marketOpen} />
            ))}
          </ul>
          <p className="footnote muted">
            Base price: Aerodrome pool on Base. Oracle price: Chainlink, which holds its last value while the market is closed. Gap = Base
            price ÷ oracle price − 1. Depth and 24 h volume are read onchain from the pool
            {data.volumeCoverage < 0.9 ? ` (volume: ${Math.round(data.volumeCoverage * 100)}% of the last day recorded so far)` : ''}.
          </p>
        </>
      )}
    </>
  )
}
