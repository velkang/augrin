import { etLabel, shortCountdown } from '../../lib/brief'
import type { Board } from '../../lib/types'

const clockFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })
const clock = (ms: number) => clockFmt.format(ms).replace(/ /g, ' ')
const FULL_DAY_MS = 6.5 * 3_600_000

const PHASE: Readonly<Record<Board['market']['phase'], string>> = {
  open: 'Market open', 'pre-open': 'Before the open', 'after-close': 'After the close', weekend: 'Weekend', holiday: 'Market holiday',
}

interface Cell {
  readonly label: string
  readonly value: string
  readonly extra?: string
  readonly tone?: 'accent' | 'down'
}

function cells(board: Board, nowMs: number): readonly Cell[] {
  const { market } = board
  const past = board.rows.filter((r) => r.status === 'ok' && r.headline)
  const pastCell: Cell = { label: 'Past the 1% line', value: `${past.length} of ${board.rows.length}`, extra: past.map((r) => r.ticker).join(' '), tone: 'down' }
  const callCell: Cell = { label: "Augrin's calls", value: `${etLabel(board.nextCallMs)} ET`, extra: shortCountdown(board.nextCallMs - nowMs) }
  if (market.open) {
    return [
      { label: 'Today', value: PHASE.open },
      { label: 'Wall St closes', value: `${clock(market.closesAtMs)} ET`, extra: shortCountdown(market.closesAtMs - nowMs) },
      callCell,
      pastCell,
    ]
  }
  const early = market.nextCloseMs - market.nextOpenMs < FULL_DAY_MS
  return [
    { label: 'Today', value: PHASE[market.phase], tone: 'accent' },
    { label: 'Wall St opens', value: `${etLabel(market.nextOpenMs)} ET`, extra: shortCountdown(market.nextOpenMs - nowMs) },
    { label: 'Closes', value: `${clock(market.nextCloseMs)} ET`, extra: early ? 'early' : undefined },
    callCell,
    pastCell,
  ]
}

/** One ruled strip with every time that matters: today, the next open and close, Augrin's calls, and how many are past 1%. */
export function StatusStrip({ board, nowMs }: { readonly board: Board; readonly nowMs: number }) {
  return (
    <div className="status-strip" role="status">
      {cells(board, nowMs).map((c) => (
        <div key={c.label}>
          <span className="status-label">{c.label}</span>
          <span className={`status-value${c.tone ? ` tone-${c.tone === 'accent' ? 'accent' : 'down'}` : ''}`}>
            {c.value}
            {c.extra && <span className="status-extra"> · {c.extra}</span>}
          </span>
        </div>
      ))}
    </div>
  )
}
