import { COINBASE_BTC_SPOT_URL, EXTERNAL_TIMEOUT_MS, FINNHUB_NEWS_URL, HEADLINE_MAX_CHARS, NEWS_LOOKBACK_HOURS, NEWS_MAX_ITEMS, NEWS_SUMMARY_CHARS } from './config'

export type HttpFetcher = (url: string, init: RequestInit) => Promise<Response>

export interface NewsItem {
  readonly id: number
  readonly headline: string
  readonly source: string
  readonly url: string
  /** unix seconds */
  readonly publishedAt: number
  readonly summary: string
}

const defaultFetcher: HttpFetcher = (url, init) => fetch(url, init)
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isHttpUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\//.test(v)
/** One line, capped: a headline must not be able to fake extra prompt lines. */
const clean = (text: string, max: number): string => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max)}…` : line
}

function toItem(raw: unknown): NewsItem | null {
  if (!isRecord(raw)) return null
  const { id, headline, source, url, datetime, summary } = raw
  if (typeof id !== 'number' || typeof headline !== 'string' || headline === '' || typeof datetime !== 'number' || !isHttpUrl(url)) return null
  return {
    id,
    headline: clean(headline, HEADLINE_MAX_CHARS),
    source: typeof source === 'string' ? source : 'unknown',
    url,
    publishedAt: datetime,
    summary: typeof summary === 'string' ? clean(summary, NEWS_SUMMARY_CHARS) : '',
  }
}

/** Finnhub company-news: newest first, at most `max` items, only http(s) links. */
export function parseFinnhubNews(body: unknown, max: number = NEWS_MAX_ITEMS): readonly NewsItem[] {
  if (!Array.isArray(body)) return []
  const items = body.map(toItem).filter((i): i is NewsItem => i !== null)
  return [...items].sort((a, b) => b.publishedAt - a.publishedAt).slice(0, max)
}

const isoDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

export interface CompanyNewsInput {
  readonly symbol: string
  /** Finnhub key (Worker secret FINNHUB_API_KEY), sent as a header, never in errors. */
  readonly apiKey: string
  readonly nowMs: number
  readonly fetcher?: HttpFetcher
}

export async function fetchCompanyNews({ symbol, apiKey, nowMs, fetcher = defaultFetcher }: CompanyNewsInput): Promise<readonly NewsItem[]> {
  const from = isoDate(nowMs - NEWS_LOOKBACK_HOURS * 3_600_000)
  const url = `${FINNHUB_NEWS_URL}?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${isoDate(nowMs)}`
  const res = await fetcher(url, { headers: { 'x-finnhub-token': apiKey, accept: 'application/json' }, signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS) })
  if (!res.ok) throw new Error(`Finnhub HTTP ${res.status}`)
  return parseFinnhubNews(await res.json().catch(() => null))
}

/** BTC-USD spot from Coinbase's public API (context for MSTR). null when unavailable. */
export async function fetchBtcSpot(fetcher: HttpFetcher = defaultFetcher): Promise<number | null> {
  try {
    const res = await fetcher(COINBASE_BTC_SPOT_URL, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS) })
    if (!res.ok) return null
    const body: unknown = await res.json()
    const amount = isRecord(body) && isRecord(body.data) ? Number(body.data.amount) : Number.NaN
    return Number.isFinite(amount) && amount > 0 ? amount : null
  } catch {
    return null
  }
}
