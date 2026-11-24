import { decodeFunctionResult, encodeFunctionData, type Address } from 'viem'
import { feedRoundsAbi } from './call-log-abi'
import { readMany } from './read-many'

export interface RoundQuery {
  readonly key: number
  readonly feed: Address
  /** Unix seconds: the call's resolveAfter. */
  readonly after: number
  /** The call's reference round: known to be updated before `after`. */
  readonly refRoundId: bigint
}

interface Search {
  readonly query: RoundQuery
  /** Updated before `after`. */
  readonly lo: bigint
  /** Updated at or after `after`. */
  readonly hi: bigint
}

const PHASE_SHIFT = 64n
const MAX_STEPS = 64
const phaseOf = (roundId: bigint): bigint => roundId >> PHASE_SHIFT

const decodeRound = (hex: `0x${string}`, fn: 'latestRoundData' | 'getRoundData') => {
  const [roundId, , , updatedAt] = decodeFunctionResult({ abi: feedRoundsAbi, functionName: fn, data: hex })
  return { roundId, updatedAt: Number(updatedAt) }
}

async function latestRounds(rpcUrls: readonly string[], feeds: readonly Address[]) {
  const results = await readMany(rpcUrls, feeds.map((target) => ({ target, callData: encodeFunctionData({ abi: feedRoundsAbi, functionName: 'latestRoundData' }) })))
  return new Map(feeds.map((feed, i) => {
    if (!results[i].success) throw new Error(`latestRoundData failed for ${feed}`)
    return [feed.toLowerCase(), decodeRound(results[i].returnData, 'latestRoundData')]
  }))
}

/** One multicall probes the middle round of every open search and halves each range. */
async function narrow(rpcUrls: readonly string[], searches: readonly Search[], step: number): Promise<readonly Search[]> {
  const open = searches.filter((s) => s.hi - s.lo > 1n)
  if (open.length === 0) return searches
  if (step >= MAX_STEPS) throw new Error('round search did not converge')
  const mids = open.map((s) => s.lo + (s.hi - s.lo) / 2n)
  const results = await readMany(rpcUrls, open.map((s, i) => ({ target: s.query.feed, callData: encodeFunctionData({ abi: feedRoundsAbi, functionName: 'getRoundData', args: [mids[i]] }) })))
  const next = new Map(open.map((s, i) => {
    if (!results[i].success) throw new Error(`getRoundData(${mids[i]}) failed`)
    const { updatedAt } = decodeRound(results[i].returnData, 'getRoundData')
    return [s.query.key, updatedAt >= s.query.after ? { ...s, hi: mids[i] } : { ...s, lo: mids[i] }]
  }))
  return narrow(rpcUrls, searches.map((s) => next.get(s.query.key) ?? s), step + 1)
}

/**
 * After a phase change the ref round is in the old phase. CallLog accepts rounds 2+ of the current phase, so the search
 * starts at round 1 of the new phase, provided round 1 itself is before `after` (otherwise no round can qualify).
 */
async function newPhaseStarts(rpcUrls: readonly string[], searches: readonly Search[]): Promise<readonly Search[]> {
  const firsts = searches.map((s) => (phaseOf(s.hi) << PHASE_SHIFT) + 1n)
  const results = await readMany(rpcUrls, searches.map((s, i) => ({ target: s.query.feed, callData: encodeFunctionData({ abi: feedRoundsAbi, functionName: 'getRoundData', args: [firsts[i]] }) })))
  return searches.flatMap((s, i) => {
    if (!results[i].success) return []
    const { updatedAt } = decodeRound(results[i].returnData, 'getRoundData')
    return updatedAt < s.query.after && s.hi > firsts[i] ? [{ ...s, lo: firsts[i] }] : []
  })
}

/**
 * For each call, the feed's first round updated at or after `after` (what CallLog.resolve expects), searched in the
 * feed's current phase, or null when the feed hasn't updated since then (or no round in this phase can qualify).
 */
export async function firstRoundsAtOrAfter(rpcUrls: readonly string[], queries: readonly RoundQuery[]): Promise<ReadonlyMap<number, bigint | null>> {
  if (queries.length === 0) return new Map()
  const latest = await latestRounds(rpcUrls, [...new Set(queries.map((q) => q.feed))])
  const ready = queries.flatMap((query) => {
    const head = latest.get(query.feed.toLowerCase())
    return head !== undefined && head.updatedAt >= query.after ? [{ query, lo: query.refRoundId, hi: head.roundId }] : []
  })
  const samePhase = ready.filter((s) => phaseOf(s.hi) === phaseOf(s.lo))
  const moved = await newPhaseStarts(rpcUrls, ready.filter((s) => phaseOf(s.hi) !== phaseOf(s.lo)))
  const done = await narrow(rpcUrls, [...samePhase, ...moved], 0)
  const found = new Map(done.map((s) => [s.query.key, s.hi]))
  return new Map(queries.map((q) => [q.key, found.get(q.key) ?? null]))
}
