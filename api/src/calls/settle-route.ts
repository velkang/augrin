import type { Context } from 'hono'
import { CALL_LOG, rpcUrlsOf } from '@augrin/chain'
import { SETTLE_CACHE_SECONDS } from '../config'
import { cached } from '../edge-cache'
import { TICKER_BY_NAME } from '../tickers'
import { limiterKey } from '../trade/trade-route'
import { readCall } from './calls-store'
import { firstRoundsAtOrAfter } from './rounds'

const NO_STORE = { 'cache-control': 'no-store' }

type SettleEnv = Env & { SETTLE_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> } }

interface SettleArgs {
  readonly callId: number
  readonly contract: string
  readonly function: string
  readonly outcome: string
  readonly resolveAfter: number
  readonly roundId: string | null
}

async function settleArgs(env: Env, callId: number, nowMs: number): Promise<SettleArgs | null> {
  const call = await readCall(env.DB, callId)
  if (!call) return null
  const base = { callId, contract: CALL_LOG, function: 'resolve(uint256,uint80)', outcome: call.outcome, resolveAfter: call.resolveAfter }
  const feed = TICKER_BY_NAME.get(call.ticker)?.feed
  if (call.outcome !== 'pending' || !feed || nowMs / 1000 < call.resolveAfter) return { ...base, roundId: null }
  const rounds = await firstRoundsAtOrAfter(rpcUrlsOf(env), [{ key: callId, feed, after: call.resolveAfter, refRoundId: BigInt(call.refRoundId) }])
  const roundId = rounds.get(callId)
  return { ...base, roundId: roundId === null || roundId === undefined ? null : roundId.toString() }
}

/**
 * GET /api/calls/:id/settle — what anyone needs to settle a call themselves: CallLog.resolve(callId, roundId), with
 * roundId the feed's first round at or after the call's resolveAfter (null until it exists). One row read; the RPC
 * search is cached per call for a minute and requests are rate-limited, so it can't be used to drain the RPC quota.
 */
export async function settleArgsRoute(c: Context<{ Bindings: Env }>): Promise<Response> {
  const env = c.env as SettleEnv
  const raw = c.req.param('id') ?? ''
  if (!/^\d{1,9}$/.test(raw)) return c.json({ success: false, error: 'Call id must be a number' }, 400, NO_STORE)
  if (env.SETTLE_LIMITER && !(await env.SETTLE_LIMITER.limit({ key: limiterKey(c.req.header('cf-connecting-ip')) })).success) {
    return c.json({ success: false, error: 'Too many requests; wait a minute' }, 429, NO_STORE)
  }
  const nowMs = Date.now()
  const args = await cached(`settle:${raw}:${Math.floor(nowMs / (SETTLE_CACHE_SECONDS * 1000))}`, SETTLE_CACHE_SECONDS, () => settleArgs(env, Number(raw), nowMs))
  if (!args) return c.json({ success: false, error: 'No such call' }, 404, NO_STORE)
  return c.json({ success: true, data: args }, 200, NO_STORE)
}
