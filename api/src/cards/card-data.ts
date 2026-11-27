import { getBoard, type Board, type BoardRow } from '../board'
import { cachedTrackRecord, type CallView } from '../calls/track-record'
import type { MarketStatus } from '../calendar'
import { cardIdOf, type CardRequest } from './card-id'

/** What a card shows, frozen when it was made: the card page renders it, so the image never drifts from the moment. */
export type CardData =
  | { readonly kind: 'brief'; readonly id: string; readonly createdAt: number; readonly market: MarketStatus; readonly nextCallMs: number; readonly rows: readonly BoardRow[] }
  | { readonly kind: 'stock'; readonly id: string; readonly createdAt: number; readonly market: MarketStatus; readonly nextCallMs: number; readonly row: BoardRow }
  | { readonly kind: 'call'; readonly id: string; readonly createdAt: number; readonly call: CallView }

export type Built = { readonly ok: true; readonly id: string; readonly build: () => CardData } | { readonly ok: false; readonly status: 404; readonly error: string }

function fromBoard(request: Exclude<CardRequest, { kind: 'call' }>, board: Board, nowMs: number): Built {
  const base = { createdAt: nowMs, market: board.market, nextCallMs: board.nextCallMs }
  if (request.kind === 'brief') {
    const id = cardIdOf({ kind: 'brief' }, nowMs)
    return { ok: true, id, build: () => ({ kind: 'brief', id, ...base, rows: board.rows }) }
  }
  const row = board.rows.find((r) => r.ticker === request.ticker)
  if (!row) return { ok: false, status: 404, error: 'No price for that stock right now' }
  const id = cardIdOf({ kind: 'stock', ticker: request.ticker }, nowMs)
  return { ok: true, id, build: () => ({ kind: 'stock', id, ...base, row }) }
}

/** The card id for a request, and how to build its data (only called when the card doesn't exist yet). */
export async function cardFor(db: D1Database, request: CardRequest, nowMs: number): Promise<Built> {
  if (request.kind !== 'call') return fromBoard(request, await getBoard(db, nowMs), nowMs)
  const call = (await cachedTrackRecord(db, nowMs)).calls.find((c) => c.callId === request.callId)
  if (!call) return { ok: false, status: 404, error: 'No such call' }
  const id = cardIdOf({ kind: 'call', callId: call.callId, outcome: call.outcome }, nowMs)
  return { ok: true, id, build: () => ({ kind: 'call', id, createdAt: nowMs, call }) }
}
