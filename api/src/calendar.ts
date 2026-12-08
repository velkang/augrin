import {
  CALENDAR_LAST_DAY, COMMIT_WINDOW_END_MINUTE, COMMIT_WINDOW_START_MINUTE, EARLY_CLOSE_MINUTE, LONG_WEEKEND_HOURS, MARKET_CLOSE_MINUTE, MARKET_OPEN_MINUTE, MARKET_TIME_ZONE,
  NYSE_EARLY_CLOSES, NYSE_HOLIDAYS,
} from './config'

export type MarketStatus =
  | { readonly open: true; readonly phase: 'open'; readonly sessionOpenMs: number; readonly closesAtMs: number }
  | {
      readonly open: false
      readonly phase: 'pre-open' | 'after-close' | 'weekend' | 'holiday'
      /** Open of the most recent session (the one that ended at lastCloseMs). */
      readonly sessionOpenMs: number
      readonly lastCloseMs: number
      readonly nextOpenMs: number
      /** Close of the next session (13:00 ET on early-close days). */
      readonly nextCloseMs: number
      readonly closedHours: number
      readonly longWeekend: boolean
    }

interface EtParts { readonly y: number; readonly m: number; readonly d: number; readonly weekday: number; readonly minute: number }
interface Session { readonly openMs: number; readonly closeMs: number }

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const SEARCH_DAYS = 10
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: MARKET_TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: 'numeric',
})

function etParts(ms: number): EtParts {
  const p = Object.fromEntries(partsFormatter.formatToParts(ms).map((x) => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day, weekday: WEEKDAYS.indexOf(p.weekday), minute: +p.hour * 60 + +p.minute }
}

const dateKey = ({ y, m, d }: Pick<EtParts, 'y' | 'm' | 'd'>) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** UTC ms of an ET wall-clock time; the offset is read from the zone, so DST is handled. */
function etToUtc(y: number, m: number, d: number, minute: number): number {
  const naive = Date.UTC(y, m - 1, d, 0, minute)
  const guess = naive + 5 * HOUR_MS
  const p = etParts(guess)
  const offset = Date.UTC(p.y, p.m - 1, p.d, 0, p.minute) - guess
  return naive - offset
}

/** The trading session on the ET calendar day containing `ms`, or null on weekends and holidays. */
function sessionOn(ms: number): Session | null {
  const p = etParts(ms)
  const key = dateKey(p)
  if (p.weekday === 0 || p.weekday === 6 || NYSE_HOLIDAYS.has(key)) return null
  const close = NYSE_EARLY_CLOSES.has(key) ? EARLY_CLOSE_MINUTE : MARKET_CLOSE_MINUTE
  return { openMs: etToUtc(p.y, p.m, p.d, MARKET_OPEN_MINUTE), closeMs: etToUtc(p.y, p.m, p.d, close) }
}

function findSession(fromMs: number, step: 1 | -1, accept: (s: Session) => boolean): Session {
  for (let i = 0; i <= SEARCH_DAYS; i++) {
    const s = sessionOn(fromMs + step * i * DAY_MS)
    if (s && accept(s)) return s
  }
  throw new Error('market calendar: no session within search window')
}

function closedPhase(nowMs: number, today: Session | null, p: EtParts): 'pre-open' | 'after-close' | 'weekend' | 'holiday' {
  if (today) return nowMs < today.openMs ? 'pre-open' : 'after-close'
  return p.weekday === 0 || p.weekday === 6 ? 'weekend' : 'holiday'
}

export function marketStatus(nowMs: number): MarketStatus {
  if (dateKey(etParts(nowMs)) > CALENDAR_LAST_DAY) {
    throw new Error(`market calendar only covers dates up to ${CALENDAR_LAST_DAY}; add the next year's holidays`)
  }
  const today = sessionOn(nowMs)
  if (today && nowMs >= today.openMs && nowMs < today.closeMs) {
    return { open: true, phase: 'open', sessionOpenMs: today.openMs, closesAtMs: today.closeMs }
  }
  const lastSession = findSession(nowMs, -1, (s) => s.closeMs <= nowMs)
  const lastCloseMs = lastSession.closeMs
  const next = findSession(nowMs, 1, (s) => s.openMs > nowMs)
  const nextOpenMs = next.openMs
  const closedHours = (nextOpenMs - lastCloseMs) / HOUR_MS
  return {
    open: false,
    phase: closedPhase(nowMs, today, etParts(nowMs)),
    sessionOpenMs: lastSession.openMs,
    lastCloseMs,
    nextOpenMs,
    nextCloseMs: next.closeMs,
    closedHours,
    longWeekend: closedHours > LONG_WEEKEND_HOURS,
  }
}

/** ET weekday (0 = Sunday) and minute of the day. */
export const etClock = (ms: number): { readonly weekday: number; readonly minute: number } => {
  const { weekday, minute } = etParts(ms)
  return { weekday, minute }
}

const labelFormatter = new Intl.DateTimeFormat('en-US', { timeZone: MARKET_TIME_ZONE, weekday: 'short', hour: 'numeric', minute: '2-digit' })

/** e.g. "Fri 3:59 PM ET". */
export const formatEt = (ms: number): string => `${labelFormatter.format(ms).replace(/ /g, ' ')} ET`

/** Start of the next Sunday commit window (19:30 ET), or of the current one while it is still open. */
export function nextCallMs(nowMs: number): number {
  for (let i = 0; i <= 7; i++) {
    const p = etParts(nowMs + i * DAY_MS)
    if (p.weekday !== 0) continue
    if (nowMs < etToUtc(p.y, p.m, p.d, COMMIT_WINDOW_END_MINUTE)) return etToUtc(p.y, p.m, p.d, COMMIT_WINDOW_START_MINUTE)
  }
  throw new Error('market calendar: no Sunday within a week')
}

/** When the next calls settle: the first open after the next commit window (a Tuesday after a Monday holiday). */
export function nextSettleMs(nowMs: number): number {
  const status = marketStatus(nextCallMs(nowMs))
  return status.open ? status.sessionOpenMs : status.nextOpenMs
}
