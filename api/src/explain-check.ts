// TEMPORARY (2026-11-24): one-off live check of the explanation path. Remove with its route and the CHECK_TOKEN secret.
import { AI_GATEWAY_OPENAI_URL, OPENAI_MODEL } from './config'
import { getBoard } from './board'
import { buildPrompt, checkExplanation, EXPLANATION_SCHEMA } from './explain-prompt'
import { fetchCompanyNews } from './news'
import { requestStructured } from './openai'
import { errorMessage } from './rpc-first'

export interface CheckResult {
  readonly ok: boolean
  readonly stage: 'board' | 'news' | 'openai' | 'check' | 'done'
  readonly error?: string
  readonly newsCount?: number
  readonly bullets?: readonly string[]
  readonly sources?: readonly string[]
  readonly confidence?: string
  readonly noClearNews?: boolean
  readonly tokens?: { readonly input: number; readonly output: number }
}

type Secrets = { OPENAI_API_KEY?: string; FINNHUB_API_KEY?: string; AI_GATEWAY_TOKEN?: string; CHECK_TOKEN?: string }

/** Constant-time comparison of two strings of the same length. */
export function tokenMatches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected || expected.length < 32 || given.length !== expected.length) return false
  const diff = [...given].reduce((acc, ch, i) => acc | (ch.charCodeAt(0) ^ expected.charCodeAt(i)), 0)
  return diff === 0
}

async function stage<T>(name: CheckResult['stage'], run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    throw Object.assign(new Error(errorMessage(error)), { stage: name })
  }
}

/** Runs the full path for one ticker, ignoring the trigger, and stores nothing. */
export async function runExplainCheck(env: Env, ticker: string, nowMs: number): Promise<CheckResult> {
  const s = env as Env & Secrets
  try {
    const board = await stage('board', () => getBoard(env.DB, nowMs))
    const row = board.rows.find((r) => r.ticker === ticker)
    if (!row) return { ok: false, stage: 'board', error: 'no row for ticker' }
    const news = await stage('news', () => fetchCompanyNews({ symbol: ticker, apiKey: s.FINNHUB_API_KEY ?? '', nowMs }))
    const { system, user } = buildPrompt({ ...row, move1h: null, btcUsd: null, nowMs }, news)
    const out = await stage('openai', () =>
      requestStructured({ apiKey: s.OPENAI_API_KEY ?? '', gatewayToken: s.AI_GATEWAY_TOKEN, baseUrl: AI_GATEWAY_OPENAI_URL, model: OPENAI_MODEL, system, user, format: EXPLANATION_SCHEMA }),
    )
    const e = await stage('check', async () => checkExplanation(out.text, news))
    return {
      ok: true, stage: 'done', newsCount: news.length, bullets: e.bullets, sources: e.sources.map((x) => x.headline),
      confidence: e.confidence, noClearNews: e.noClearNews, tokens: { input: out.usage.inputTokens, output: out.usage.outputTokens },
    }
  } catch (error) {
    const failed = (error as { stage?: CheckResult['stage'] }).stage ?? 'board'
    return { ok: false, stage: failed, error: errorMessage(error) }
  }
}
