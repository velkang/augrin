import { companyOf, gapBar } from '../../lib/brief'
import { sparkPath } from '../../lib/chart'
import { formatPrice, formatUsdCompact } from '../../lib/format'
import type { BoardRow } from '../../lib/types'

const signed = (gap: number) => `${gap > 0 ? '+' : gap < 0 ? '−' : ''}${(Math.abs(gap) * 100).toFixed(2)}%`

interface TableProps {
  readonly rows: readonly BoardRow[]
  readonly selected: string | null
  readonly onSelect: (ticker: string) => void
  readonly onOpen: (ticker: string) => void
}

function Row({ row, selected, onSelect, onOpen }: { readonly row: BoardRow; readonly selected: boolean } & Pick<TableProps, 'onSelect' | 'onOpen'>) {
  const live = row.status === 'ok' && row.gap !== null
  const bar = live ? gapBar(row.gap ?? 0) : null
  const spark = sparkPath(row.spark, 120, 36)
  return (
    <tr
      id={`row-${row.ticker}`}
      className={selected ? 'selected' : undefined}
      aria-selected={selected}
      onClick={() => onSelect(row.ticker)}
      onDoubleClick={() => onOpen(row.ticker)}
    >
      <th scope="row">
        <button type="button" className="row-button" onClick={() => onSelect(row.ticker)}>
          <strong>{companyOf(row.ticker)}</strong> <span>{row.ticker}</span>
        </button>
      </th>
      <td className="num right">{formatPrice(row.poolPrice)}</td>
      <td className="num right muted">{formatPrice(row.feedPrice)}</td>
      <td className={`num right gap ${live ? `tone-${(row.gap ?? 0) < 0 ? 'down' : 'up'}` : 'muted'}`}>
        {live ? signed(row.gap ?? 0) : row.status === 'paused' ? 'Paused' : '—'}
      </td>
      <td className="bar-cell" aria-hidden="true">
        <span className="gap-track">
          <span className="gap-line" style={{ left: '33.33%' }} />
          <span className="gap-line" style={{ left: '66.67%' }} />
          {bar && <span className={`gap-bar ${bar.dir}${row.headline ? ' past' : ''}`} style={{ left: `${bar.left}%`, width: `${bar.width}%` }} />}
        </span>
      </td>
      <td className="spark-cell" aria-hidden="true">
        {spark && (
          <svg viewBox="0 0 120 36" preserveAspectRatio="none">
            <path d={spark} fill="none" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
      </td>
      <td className="num right">{formatUsdCompact(row.volume24hUsd)}</td>
      <td className="num right">{formatUsdCompact(row.depthUsd)}</td>
    </tr>
  )
}

/** Every stock in one ruled table: price on Base, Wall Street's last, the gap and its bar, 48 hours, volume, depth. */
export function StockTable({ rows, selected, onSelect, onOpen }: TableProps) {
  return (
    <div className="table-wrap">
      <table className="stock-table">
        <caption className="visually-hidden">Every stock against Wall Street's last price. Arrow keys move, Enter opens.</caption>
        <thead>
          <tr>
            <th scope="col">Stock</th>
            <th scope="col" className="right">On Base</th>
            <th scope="col" className="right">Wall St last</th>
            <th scope="col" className="right">Gap</th>
            <th scope="col" className="center">3% below · level · 3% above</th>
            <th scope="col">Last 48h</th>
            <th scope="col" className="right">Vol 24h</th>
            <th scope="col" className="right">Depth</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Row key={row.ticker} row={row} selected={row.ticker === selected} onSelect={onSelect} onOpen={onOpen} />
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="muted empty">No stocks match.</p>}
    </div>
  )
}
