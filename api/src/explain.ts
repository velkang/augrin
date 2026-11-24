import { AI_GATEWAY_OPENAI_URL, EXPLAIN_REGAP, EXPLANATION_FRESH_MINUTES, OPENAI_MODEL } from './config'
import { getBoard, type BoardRow } from './board'
import { explainTrigger } from './explain-trigger'
import { buildPrompt, checkExplanation, EXPLANATION_SCHEMA } from './explain-prompt'
import { insertExplanation, readLatestExplanation, readMove1h, type StoredExplanation } from './explanations'
import { fetchBtcSpot, fetchCompanyNews } from './news'
import { requestStructured } from './openai'
import { errorMessage } from './rpc-first'
import { claimExplanation, finishClaim, readClaim } from './explain-claims'
import type { MarketStatus } from './calendar'

export interface ExplanationView {
  /** ready: shown; pending: being written; quiet: nothing triggers now; unavailable: keys not set; error: failed (retried next window). */
  readonly status: 'ready' | 'pending' | 'quiet' | 'unavailable' | 'error'
  readonly trigger: 'gap' | 'move' | null
  readonly explanation: StoredExplanation | null
  readonly note: string | null
}

type Keys = { readonly openai: string; readonly finnhub: string; readonly gateway: string | undefined }

const keysOf = (env: Env): Keys | null => {
  const e = env as Env & { OPENAI_API_KEY?: string; FINNHUB_API_KEY?: string; AI_GATEWAY_TOKEN?: string }
  return e.OPENAI_API_KEY && e.FINNHUB_API_KEY ? { openai: e.OPENAI_API_KEY, finnhub: e.FINNHUB_API_KEY, gateway: e.AI_GATEWAY_TOKEN } : null
}

const isFresh = (e: StoredExplanation, gap: number | null, nowMs: number): boolean =>
  nowMs - e.createdAt < EXPLANATION_FRESH_MINUTES * 60_000 && (gap === null || e.gap === null || Math.abs(gap - e.gap) < EXPLAIN_REGAP)

/** Keep showing an older explanation only if it was written during the current closure. */
const stillRelevant = (e: StoredExplanation | null, market: MarketStatus): StoredExplanation | null =>
  e && !market.open && e.createdAt >= market.lastCloseMs ? e : null

interface GenerateInput {
  readonly env: Env
  readonly keys: Keys
  readonly row: BoardRow
  readonly trigger: 'gap' | 'move'
  readonly move1h: number | null
  readonly nowMs: number
}

async function generate({ env, keys, row, trigger, move1h, nowMs }: GenerateInput): Promise<StoredExplanation> {
  const [news, btcUsd] = await Promise.all([
    fetchCompanyNews({ symbol: row.ticker, apiKey: keys.finnhub, nowMs }),
    row.ticker === 'MSTR' ? fetchBtcSpot() : Promise.resolve(null),
  ])
  const context = { ...row, move1h, btcUsd, nowMs }
  const { system, user } = buildPrompt(context, news)
  const out = await requestStructured({ apiKey: keys.openai, gatewayToken: keys.gateway, baseUrl: AI_GATEWAY_OPENAI_URL, model: OPENAI_MODEL, system, user, format: EXPLANATION_SCHEMA })
  const explanation = { ...checkExplanation(out.text, news), ticker: row.ticker, createdAt: nowMs, trigger, gap: row.gap }
  await insertExplanation(env.DB, { ...explanation, move1h, model: OPENAI_MODEL, inputTokens: out.usage.inputTokens, outputTokens: out.usage.outputTokens })
  return explanation
}

/** Runs generation after the response is sent, so a viewer leaving doesn't waste a paid call. */
export type WaitUntil = (promise: Promise<unknown>) => void

async function generateAndRecord(input: GenerateInput): Promise<void> {
  try {
    await generate(input)
    await finishClaim(input.env.DB, input.row.ticker, input.nowMs, 'ok')
  } catch (error) {
    console.error('explanation failed:', input.row.ticker, errorMessage(error))
    await finishClaim(input.env.DB, input.row.ticker, input.nowMs, 'failed')
  }
}

const pendingOrError = (outcome: string | null, trigger: 'gap' | 'move', latest: StoredExplanation | null): ExplanationView =>
  outcome === 'failed'
    ? { status: 'error', trigger, explanation: latest, note: 'Explanation unavailable right now; retrying in a few minutes.' }
    : { status: 'pending', trigger, explanation: latest, note: 'Writing the explanation…' }

/**
 * The explanation for a ticker's current gap: stored if still fresh; otherwise, if the spec's trigger fires, one request
 * per 10-minute window claims the job and writes it in the background while every caller sees "pending".
 */
export async function explainTicker(env: Env, ticker: string, nowMs: number, waitUntil: WaitUntil): Promise<ExplanationView> {
  const board = await getBoard(env.DB, nowMs)
  const row = board.rows.find((r) => r.ticker === ticker)
  if (!row) return { status: 'quiet', trigger: null, explanation: null, note: 'No price recorded yet.' }
  const latest = await readLatestExplanation(env.DB, ticker)
  const move1h = await readMove1h(env.DB, ticker, board.minuteTs, row.poolPrice)
  const trigger = explainTrigger({ market: board.market, status: row.status, gap: row.gap, move1h })
  const relevant = stillRelevant(latest, board.market)
  if (!trigger) return { status: 'quiet', trigger: null, explanation: relevant, note: null }
  if (latest && isFresh(latest, row.gap, nowMs)) return { status: 'ready', trigger, explanation: latest, note: null }
  const keys = keysOf(env)
  if (!keys) return { status: 'unavailable', trigger, explanation: relevant, note: 'AI explanations are not set up yet.' }
  if (await claimExplanation(env.DB, ticker, nowMs)) {
    waitUntil(generateAndRecord({ env, keys, row, trigger, move1h, nowMs }))
    return pendingOrError(null, trigger, relevant)
  }
  return pendingOrError(await readClaim(env.DB, ticker, nowMs), trigger, relevant)
}
