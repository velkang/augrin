/** Calls by anyone: when one can be made (CallLog's own rules), who has the best record, and what can be settled. */
import type { CallView, Market } from './types'

/** CallLog: the feed must be still this long, and a call must settle 6 h to 7 days ahead. */
const MIN_HELD_MS = 12 * 3_600_000
const MIN_LEAD_MS = 6 * 3_600_000
const MAX_DELAY_MS = 7 * 86_400_000
/** Slack at each boundary: the page's clock ticks once a minute, clocks drift and blocks land after the click. */
const MARGIN_MS = 10 * 60_000
/** A wallet needs this many settled calls to be ranked by hit rate. */
export const MIN_RANKED = 3

export type CallWindow =
  | { readonly open: true; readonly resolveAfter: number }
  | { readonly open: false; readonly reason: string; readonly opensAtMs?: number }

export interface WindowInput {
  readonly market: Market
  /** Unix seconds of Wall Street's last price (the feed's last update); null when unknown. */
  readonly feedUpdatedAt: number | null
  readonly paused: boolean
  readonly nowMs: number
}

/** Whether a call can be made now, mirroring CallLog.commitCall so nobody signs a call that would revert. */
export function callWindow({ market, feedUpdatedAt, paused, nowMs }: WindowInput): CallWindow {
  if (paused) return { open: false, reason: 'The oracle is paused for a corporate action.' }
  if (market.open) return { open: false, reason: 'Wall Street is open. Calls open again after the close.' }
  if (feedUpdatedAt === null) return { open: false, reason: "Wall Street's price can't be read right now." }
  const heldFrom = feedUpdatedAt * 1000 + MIN_HELD_MS + MARGIN_MS
  if (nowMs < heldFrom) return { open: false, reason: "Calls open once Wall Street's price has been still for 12 hours.", opensAtMs: heldFrom }
  const settle = market.nextOpenMs
  if (settle < nowMs + MIN_LEAD_MS + MARGIN_MS) return { open: false, reason: 'Too close to the open: a call must be made 6 hours before it.' }
  if (settle > nowMs + MAX_DELAY_MS - MARGIN_MS) return { open: false, reason: 'The next open is more than 7 days away.' }
  return { open: true, resolveAfter: Math.floor(settle / 1000) }
}

/** Anyone can settle a pending call from the first Chainlink price after its open. */
export const canSettle = (call: CallView, nowMs: number): boolean => call.outcome === 'pending' && nowMs >= call.resolveAfter * 1000

export interface LeaderRow {
  readonly author: string
  readonly label: string
  readonly isAugrin: boolean
  readonly hits: number
  /** Hits + misses + flats (void and hedged calls don't count). */
  readonly settled: number
  readonly pending: number
  readonly hitRate: number | null
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
const SETTLED = new Set(['hit', 'miss', 'flat'])

/** Calls that hedge (the same wallet called both directions on one stock for one open) can't count either way. */
function hedgedKeys(calls: readonly CallView[]): ReadonlySet<string> {
  const sides = new Map<string, Set<string>>()
  calls.forEach((c) => {
    const key = `${c.author.toLowerCase()}|${c.ticker}|${c.resolveAfter}`
    sides.set(key, new Set([...(sides.get(key) ?? []), c.direction]))
  })
  return new Set([...sides].filter(([, dirs]) => dirs.size > 1).map(([key]) => key))
}

interface Tally { readonly isAugrin: boolean; readonly hits: number; readonly settled: number; readonly pending: number }

/**
 * Every wallet that has made a call, ranked by hit rate once it has MIN_RANKED settled calls (volume alone can't buy
 * a top spot), then the rest by settled count. Augrin's row counts only calls under its published rule, as the header
 * does.
 */
export function leaderboard(calls: readonly CallView[]): readonly LeaderRow[] {
  const hedged = hedgedKeys(calls)
  const tallies = calls.reduce((map, c) => {
    const author = c.author.toLowerCase()
    const prev = map.get(author) ?? { isAugrin: false, hits: 0, settled: 0, pending: 0 }
    const counts = !hedged.has(`${author}|${c.ticker}|${c.resolveAfter}`) && (!c.isAugrin || c.counted)
    return new Map(map).set(author, {
      isAugrin: prev.isAugrin || c.isAugrin,
      hits: prev.hits + (counts && c.outcome === 'hit' ? 1 : 0),
      settled: prev.settled + (counts && SETTLED.has(c.outcome) ? 1 : 0),
      pending: prev.pending + (c.outcome === 'pending' ? 1 : 0),
    })
  }, new Map<string, Tally>())
  const rows = [...tallies].map(([author, t]): LeaderRow => ({
    author, label: t.isAugrin ? 'Augrin' : short(author), ...t, hitRate: t.settled ? t.hits / t.settled : null,
  }))
  const ranked = (r: LeaderRow) => r.settled >= MIN_RANKED
  return [...rows].sort((a, b) =>
    Number(ranked(b)) - Number(ranked(a)) || (b.hitRate ?? -1) - (a.hitRate ?? -1) || b.settled - a.settled || b.pending - a.pending)
}
