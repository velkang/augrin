/** The weekend brief: the board told as a short story, written from the live data. */
import type { BoardRow, Market } from './types'

const COMPANIES: Readonly<Record<string, string>> = {
  AAPL: 'Apple', AMZN: 'Amazon', GOOGL: 'Alphabet', META: 'Meta', MSFT: 'Microsoft',
  MSTR: 'Strategy', NVDA: 'NVIDIA', SNDK: 'SanDisk', SPCX: 'SpaceX', TSLA: 'Tesla',
}

export const companyOf = (ticker: string): string => COMPANIES[ticker] ?? ticker

const pct = (x: number): string => `${(Math.abs(x) * 100).toFixed(2)}%`

/** Rows that count for the 1% line: a live gap from a deep enough pool. */
const pastLine = (rows: readonly BoardRow[]): readonly BoardRow[] => rows.filter((r) => r.status === 'ok' && r.headline)

const withGap = (rows: readonly BoardRow[]): readonly BoardRow[] => rows.filter((r) => r.status === 'ok' && r.gap !== null)

const KICKERS: Readonly<Record<Exclude<Market['phase'], 'open'>, string>> = {
  weekend: 'The weekend so far',
  holiday: 'The holiday so far',
  'after-close': 'Tonight so far',
  'pre-open': 'Before the open',
}

function names(rows: readonly BoardRow[]): string {
  const list = rows.map((r) => companyOf(r.ticker))
  return list.length === 2 ? `${list[0]} and ${list[1]}` : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`
}

function headlineOf(past: readonly BoardRow[]): string {
  if (past.length === 0) return 'Nothing is past the line yet.'
  if (past.length === 1) return `${companyOf(past[0].ticker)} is the only stock past the line.`
  if (past.length <= 3) return `${names(past)} are past the line.`
  return `${past.length} stocks are past the line.`
}

function ledeOf(past: readonly BoardRow[], live: readonly BoardRow[]): string {
  const others = live.filter((r) => !past.includes(r))
  const within = others.length ? Math.max(...others.map((r) => Math.abs(r.gap ?? 0))) : 0
  if (past.length === 0) return `All ${live.length} stocks sit within ${pct(within)} of Wall Street's last price.`
  const lead = past.length === 1
    ? `On Base it trades ${pct(past[0].gap ?? 0)} ${(past[0].gap ?? 0) < 0 ? 'below' : 'above'} Wall Street's last price.`
    : `The biggest gap is ${pct(Math.max(...past.map((r) => Math.abs(r.gap ?? 0))))}.`
  if (others.length === 0) return lead
  return others.length === 1 ? `${lead} The other one sits within ${pct(within)}.` : `${lead} The other ${others.length} sit within ${pct(within)}.`
}

export interface Story {
  readonly kicker: string
  readonly headline: string
  readonly lede: string
}

export function briefStory(rows: readonly BoardRow[], market: Market): Story {
  if (market.open) {
    return { kicker: 'Market open', headline: 'Wall Street is open.', lede: 'Base prices follow the live market until the close. The gaps open up after it.' }
  }
  const live = withGap(rows)
  const past = pastLine(rows)
  return { kicker: KICKERS[market.phase], headline: headlineOf(past), lede: ledeOf(past, live) }
}

/** The stock the brief features: the biggest gap past the line, else the biggest gap at all. */
export function oneToWatch(rows: readonly BoardRow[]): BoardRow | null {
  const byGap = [...withGap(rows)].sort((a, b) => Math.abs(b.gap ?? 0) - Math.abs(a.gap ?? 0))
  return pastLine(byGap)[0] ?? byGap[0] ?? null
}

const etFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' })
const etTime = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })
/** "Fri 9:30 AM" (narrow spaces from Intl normalised). */
export const etLabel = (ms: number): string => etFmt.format(ms).replace(/ /g, ' ')
const etClock = (ms: number): string => etTime.format(ms).replace(/ /g, ' ')

export interface Step {
  readonly when: string
  readonly what: string
}

const SHORT_DAY_MS = 6 * 3_600_000 + 30 * 60_000 // a full session is 6.5 h

/**
 * What happens next, in order: the next open (if before the call), the call, and the open that settles it. The
 * settle time comes from the API's calendar (holidays included); without it, the usual Monday open.
 */
export function nextSteps(market: Market, nextCallMs: number, nowMs: number, settleMs?: number): readonly Step[] {
  const call: Step = { when: etLabel(nextCallMs), what: "Every stock 1% or more from Wall Street's last price gets a call, onchain." }
  const settle: Step = { when: settleMs ? etLabel(settleMs) : 'Mon 9:30 AM', what: 'The open settles the calls. Anyone can check them.' }
  if (market.open || market.nextOpenMs > nextCallMs || nowMs > nextCallMs) return [call, settle]
  const short = market.nextCloseMs - market.nextOpenMs < SHORT_DAY_MS
  const open: Step = {
    when: etLabel(market.nextOpenMs),
    what: short ? `Wall Street opens for a short day, closing at ${etClock(market.nextCloseMs)} ET.` : 'Wall Street opens.',
  }
  return [open, call, settle]
}

/** Half-width of the gap chart: a 3% gap fills one side. */
export const GAP_SCALE = 0.03

export interface GapBar {
  /** Percent offsets inside the track (0–100). */
  readonly left: number
  readonly width: number
  readonly dir: 'up' | 'down'
}

/** Where a gap's bar sits on the diverging chart: below Wall Street to the left of centre, above to the right. */
export function gapBar(gap: number): GapBar {
  const width = (Math.min(Math.abs(gap), GAP_SCALE) / GAP_SCALE) * 50
  return gap < 0 ? { left: 50 - width, width, dir: 'down' } : { left: 50, width, dir: 'up' }
}

/** "in 3 days 5 hours", "in 4 hours 10 minutes", "in 12 minutes", "now". */
export function countdownWords(ms: number): string {
  if (ms <= 60_000) return 'now'
  const minutes = Math.floor(ms / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  if (days > 0) return `in ${unit(days, 'day')}${hours ? ` ${unit(hours, 'hour')}` : ''}`
  if (hours > 0) return `in ${unit(hours, 'hour')}${mins ? ` ${unit(mins, 'minute')}` : ''}`
  return `in ${unit(mins, 'minute')}`
}

export interface FeaturePaths {
  /** SVG path of the Base price. */
  readonly pool: string
  /** y of Wall Street's last price on the same scale, or null without a price. */
  readonly wallY: number | null
}

/** The feature chart: Base prices and Wall Street's last price on one scale, so the gap shows. */
export function featurePaths(values: readonly number[], wall: number | null, width: number, height: number, pad = 8): FeaturePaths {
  if (values.length < 2) return { pool: '', wallY: null }
  const all = wall === null ? values : [...values, wall]
  const min = Math.min(...all)
  const span = Math.max(...all) - min || 1
  const y = (v: number) => Math.round((pad + (height - 2 * pad) * (1 - (v - min) / span)) * 10) / 10
  const step = width / (values.length - 1)
  const pool = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${Math.round(i * step * 10) / 10},${y(v)}`).join(' ')
  return { pool, wallY: wall === null ? null : y(wall) }
}

/** Compact countdown for dense views: "3d 6h", "20h 50m", "12m", "now". */
export function shortCountdown(ms: number): string {
  if (ms <= 60_000) return 'now'
  const minutes = Math.floor(ms / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days > 0) return `${days}d ${hours}h`
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`
}
