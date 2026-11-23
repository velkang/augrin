import { trendTone } from '../lib/chart'
import { formatPrice } from '../lib/format'
import { tickerHref } from '../lib/route'
import type { BoardRow } from '../lib/types'
import { DepthBadge } from './DepthBadge'
import { GapPill } from './GapPill'
import { Link } from './Link'
import { Sparkline } from './Sparkline'

function verdict(row: BoardRow, marketOpen: boolean): string | null {
  if (marketOpen) return null
  if (row.status === 'paused') return 'Oracle paused for a corporate action'
  if (row.status === 'no-data') return row.note ?? 'No price right now'
  if (row.headline) return 'Past the 1% line'
  if (row.liquidity === 'thin' && row.gap !== null && Math.abs(row.gap) >= 0.01) return 'Past 1%, but the pool is thin'
  return 'Inside the noise'
}

export function BoardRowView({ row, marketOpen }: { readonly row: BoardRow; readonly marketOpen: boolean }) {
  const note = verdict(row, marketOpen)
  return (
    <li className={`row${row.headline && !marketOpen ? ' row-headline' : ''}`}>
      <Link href={tickerHref(row.ticker)} className="row-link" ariaLabel={`${row.symbol}: open details`}>
        <span className="row-main">
          <span className="row-ticker">{row.ticker}</span>
          <span className="row-price num">{formatPrice(row.poolPrice)}</span>
          <GapPill gap={row.status === 'ok' ? row.gap : null} />
        </span>
        <span className="row-sub">
          <span className="muted num">
            {formatPrice(row.feedPrice)} · {row.oracleLabel.replace('last oracle price · ', 'oracle ').replace(' ET', '')}
          </span>
          <DepthBadge row={row} />
        </span>
        {note && <span className={`row-note${row.headline ? ' row-note-hot' : ''}`}>{note}</span>}
        <Sparkline values={row.spark} tone={trendTone(row.spark)} />
      </Link>
    </li>
  )
}
