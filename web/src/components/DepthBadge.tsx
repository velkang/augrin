import { formatUsdCompact } from '../lib/format'
import type { BoardRow } from '../lib/types'

/** Matches the API's MIN_DEPTH_USD: below it a gap is never a headline. */
const MIN_DEPTH_USD = 200_000

/** Pool depth (USDC + stock held by the pool), read onchain each minute. */
export function DepthBadge({ row }: { readonly row: BoardRow }) {
  if (row.depthUsd === null) return <span className="badge">Depth n/a</span>
  const thin = row.depthUsd < MIN_DEPTH_USD
  return (
    <span className={`badge${thin ? ' badge-thin' : ''}`} title="Pool liquidity, read onchain">
      Depth {formatUsdCompact(row.depthUsd)}
    </span>
  )
}
