import { TICKER_BY_NAME } from '../tickers'
import type { Outcome } from '../calls/call-log-abi'

/** A share card's moment is frozen per 15 minutes, so repeat shares reuse one image (Browser Run minutes are scarce). */
const BUCKET_MS = 15 * 60_000

export type CardRequest =
  | { readonly kind: 'brief' }
  | { readonly kind: 'stock'; readonly ticker: string }
  | { readonly kind: 'call'; readonly callId: number }

export type CardKey =
  | { readonly kind: 'brief' }
  | { readonly kind: 'stock'; readonly ticker: string }
  | { readonly kind: 'call'; readonly callId: number; readonly outcome: Outcome }

const ID = /^(brief-\d{6,9}|stock-[A-Z]{1,6}-\d{6,9}|call-\d{1,9}-(pending|hit|miss|flat|void))$/

export function cardIdOf(key: CardKey, nowMs: number): string {
  const bucket = Math.floor(nowMs / BUCKET_MS)
  if (key.kind === 'brief') return `brief-${bucket}`
  if (key.kind === 'stock') return `stock-${key.ticker}-${bucket}`
  return `call-${key.callId}-${key.outcome}`
}

/** Only ids this API makes: also what keeps R2 keys and the screenshot URL safe. */
export const isCardId = (id: string): boolean => ID.test(id)

export type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }

/** Validates POST /api/cards bodies. */
export function parseCardRequest(body: unknown): Parsed<CardRequest> {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Send a JSON body' }
  const b = body as Record<string, unknown>
  if (b.kind === 'brief') return { ok: true, value: { kind: 'brief' } }
  if (b.kind === 'stock') {
    const ticker = typeof b.ticker === 'string' ? b.ticker.toUpperCase() : ''
    return TICKER_BY_NAME.has(ticker) ? { ok: true, value: { kind: 'stock', ticker } } : { ok: false, error: 'Unknown ticker' }
  }
  if (b.kind === 'call') {
    const id = b.callId
    return typeof id === 'number' && Number.isInteger(id) && id >= 0 && id < 1e9
      ? { ok: true, value: { kind: 'call', callId: id } }
      : { ok: false, error: 'callId must be a call number' }
  }
  return { ok: false, error: 'kind must be brief, stock or call' }
}
