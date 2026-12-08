import type { Context } from 'hono'
import { CALL_LOG, rpcUrlsOf } from '@augrin/chain'
import { TICKER_BY_NAME } from '../tickers'
import { readAllCalls } from './calls-store'
import { firstRoundsAtOrAfter } from './rounds'

const NO_STORE = { 'cache-control': 'no-store' }

/**
 * GET /api/calls/:id/settle — what anyone needs to settle a call themselves: CallLog.resolve(callId, roundId), with
 * roundId the feed's first round at or after the call's resolveAfter. `roundId` is null until that round exists.
 */
export async function settleArgsRoute(c: Context<{ Bindings: Env }>): Promise<Response> {
  const raw = c.req.param('id') ?? ''
  if (!/^\d{1,9}$/.test(raw)) return c.json({ success: false, error: 'Call id must be a number' }, 400, NO_STORE)
  const callId = Number(raw)
  const call = (await readAllCalls(c.env.DB)).find((r) => r.callId === callId)
  if (!call) return c.json({ success: false, error: 'No such call' }, 404, NO_STORE)
  const base = { callId, contract: CALL_LOG, function: 'resolve(uint256,uint80)', outcome: call.outcome, resolveAfter: call.resolveAfter }
  const feed = TICKER_BY_NAME.get(call.ticker)?.feed
  if (call.outcome !== 'pending' || !feed || Date.now() / 1000 < call.resolveAfter) {
    return c.json({ success: true, data: { ...base, roundId: null } }, 200, NO_STORE)
  }
  const rounds = await firstRoundsAtOrAfter(rpcUrlsOf(c.env), [{ key: callId, feed, after: call.resolveAfter, refRoundId: BigInt(call.refRoundId) }])
  const roundId = rounds.get(callId)
  return c.json({ success: true, data: { ...base, roundId: roundId === null || roundId === undefined ? null : roundId.toString() } }, 200, NO_STORE)
}
