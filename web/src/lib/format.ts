/** Display formatting. Every gap has a sign and an arrow, so meaning never rests on colour alone. */

export type Tone = 'up' | 'down' | 'flat'

/** Matches the API's FLAT_THRESHOLD (0.05%). */
const FLAT = 0.0005
const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000

const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const usd4 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 4 })
const usdCompact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumSignificantDigits: 3 })

export const formatPrice = (value: number | null): string => (value === null ? '—' : value < 1 ? usd4.format(value) : usd2.format(value))

export const formatUsdCompact = (value: number | null): string => (value === null ? '—' : usdCompact.format(value))

export function formatGap(gap: number | null): { readonly text: string; readonly tone: Tone } {
  if (gap === null) return { text: '—', tone: 'flat' }
  const pct = `${(Math.abs(gap) * 100).toFixed(2)}%`
  if (Math.abs(gap) < FLAT) return { text: pct, tone: 'flat' }
  return gap > 0 ? { text: `▲ ${pct}`, tone: 'up' } : { text: `▼ ${pct}`, tone: 'down' }
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return 'now'
  if (ms < MINUTE_MS) return '<1m'
  const hours = Math.floor(ms / HOUR_MS)
  const minutes = Math.floor((ms % HOUR_MS) / MINUTE_MS)
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
}

export type BannerMarket =
  | { readonly open: true; readonly phase: 'open'; readonly closesAtMs: number }
  | { readonly open: false; readonly phase: string; readonly nextOpenMs: number; readonly longWeekend: boolean }

export function marketBanner(market: BannerMarket, nowMs: number): string {
  if (market.open) return `Market open · closes in ${formatCountdown(market.closesAtMs - nowMs)}`
  const label = market.longWeekend ? 'Wall St closed (long weekend)' : 'Wall St closed'
  return `${label} · opens in ${formatCountdown(market.nextOpenMs - nowMs)}`
}
