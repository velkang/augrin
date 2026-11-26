import { etLabel } from '../../lib/brief'
import type { Market } from '../../lib/types'

const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' })
const clockFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })
const clock = (ms: number) => clockFmt.format(ms).replace(/ /g, ' ')

const PHASE: Readonly<Record<Market['phase'], string>> = {
  open: 'Market open',
  'pre-open': 'Before the open',
  'after-close': 'After the close',
  weekend: 'Weekend',
  holiday: 'Market holiday',
}

const FULL_DAY_MS = 6.5 * 3_600_000

function status(market: Market): string {
  if (market.open) return `Wall Street is open until ${clock(market.closesAtMs)} ET`
  const short = market.nextCloseMs - market.nextOpenMs < FULL_DAY_MS
  return `Wall Street reopens ${etLabel(market.nextOpenMs)} ET${short ? `, closes early at ${clock(market.nextCloseMs)}` : ''}`
}

/** The date in New York, what kind of day it is, and when Wall Street next opens. */
export function Dateline({ market, nowMs }: { readonly market: Market; readonly nowMs: number }) {
  return (
    <p className="dateline">
      <span>
        {dayFmt.format(nowMs)} · <span className={market.open ? undefined : 'live'}>{PHASE[market.phase]}</span>
      </span>
      <span>{status(market)}</span>
    </p>
  )
}
