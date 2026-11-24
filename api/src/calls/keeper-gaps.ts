import { CALL_LOG, TICKERS } from '@augrin/chain'
import { decodeGapInfo, encodeGapInfoCall, type OnchainGap } from '../onchain-gap'
import { errorMessage } from '../rpc-first'
import type { TickerGap } from './call-rule'
import { readMany } from './read-many'

const AGREEING_RPCS = 2

async function gapsFrom(url: string): Promise<ReadonlyMap<string, OnchainGap | null>> {
  const results = await readMany([url], TICKERS.map((t) => ({ target: CALL_LOG, callData: encodeGapInfoCall(t.ticker) })))
  return new Map(TICKERS.map((t, i) => [t.ticker, results[i].success ? decodeGapInfo(results[i].returnData) : null]))
}

async function firstAnswers(rpcUrls: readonly string[], wanted: number): Promise<readonly ReadonlyMap<string, OnchainGap | null>[]> {
  const answers = await Promise.all(rpcUrls.map((url) => gapsFrom(url).catch((error: unknown) => new Error(errorMessage(error)))))
  const ok = answers.filter((a): a is ReadonlyMap<string, OnchainGap | null> => !(a instanceof Error))
  if (ok.length < wanted) throw new Error(`only ${ok.length} RPC(s) answered gapInfo; ${wanted} must agree before a call`)
  return ok.slice(0, wanted)
}

/** Both reads agree on the side and the pause flag: keep the smaller gap (the rule must hold on both). */
function agreed(a: OnchainGap | null, b: OnchainGap | null): OnchainGap | null {
  if (!a || !b || a.paused !== b.paused || Math.sign(a.gap) !== Math.sign(b.gap)) return null
  return Math.abs(a.gap) <= Math.abs(b.gap) ? a : b
}

/**
 * CallLog.gapInfo for every ticker, read from two different RPCs. A call is published under Augrin's name for good,
 * so one lying or broken RPC must not be able to pick its direction: a ticker the reads disagree on gets no call.
 */
export async function readAgreedGaps(rpcUrls: readonly string[]): Promise<readonly TickerGap[]> {
  const [first, second] = await firstAnswers(rpcUrls, AGREEING_RPCS)
  return TICKERS.map((t) => ({ ticker: t.ticker, gap: agreed(first.get(t.ticker) ?? null, second.get(t.ticker) ?? null) }))
}
