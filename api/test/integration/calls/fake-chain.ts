import { CALL_LOG, MULTICALL3, multicall3Abi, TICKERS } from '@augrin/chain'
import { encodeAggregateResult } from '@augrin/chain/testing'
import {
  decodeFunctionData, encodeAbiParameters, encodeEventTopics, encodeFunctionResult, parseAbiParameters, type Address, type Hex,
} from 'viem'
import { callLogAbi, feedRoundsAbi } from '../../../src/calls/call-log-abi'
import { encodeGapInfoCall } from '../../../src/onchain-gap'

/** Thu 26 Nov 2026-ish feed times; round ids are (phase 2 << 64) + n. */
export const PHASE = 2n << 64n
export const round = (n: number): bigint => PHASE + BigInt(n)

export interface FakeCall {
  readonly author: Address
  readonly committedAt: number
  readonly resolveAfter: number
  readonly marketId: number
  readonly direction: 0 | 1
  readonly refRoundId: bigint
  readonly refUpdatedAt: number
  readonly resolvedRoundId: bigint
  readonly outcome: number
  readonly refPrice: bigint
  readonly gapAtCommit: bigint
  readonly resolvedPrice: bigint
  readonly resolvedUpdatedAt: number
  readonly reasonHash: Hex
  readonly multiplierAtCommit: bigint
}

export const AUTHOR: Address = '0x00000000000000000000000000000000000000aa'
export const RESOLVER: Address = '0x00000000000000000000000000000000000000bb'

export const fakeCall = (o: Partial<FakeCall> = {}): FakeCall => ({
  author: AUTHOR, committedAt: 1_796_000_000, resolveAfter: 1_796_051_400, marketId: 6, direction: 0, refRoundId: round(100),
  refUpdatedAt: 1_795_800_000, resolvedRoundId: 0n, outcome: 0, refPrice: 13_400_000_000n, gapAtCommit: 18_700_000_000_000_000n,
  resolvedPrice: 0n, resolvedUpdatedAt: 0, reasonHash: `0x${'ab'.repeat(32)}`, multiplierAtCommit: 10n ** 18n, ...o,
})

const txHash = (n: number): Hex => `0x${n.toString(16).padStart(64, '0')}`

/** A HyperSync log object for CallCommitted / CallResolved. */
export function committedLog(callId: number, c: FakeCall, tx: number) {
  const [t0, t1, t2, t3] = encodeEventTopics({ abi: callLogAbi, eventName: 'CallCommitted', args: { callId: BigInt(callId), author: c.author, marketId: c.marketId } })
  const data = encodeAbiParameters(parseAbiParameters('uint8, uint80, int128, int128, uint40, uint40, bytes32'),
    [c.direction, c.refRoundId, c.refPrice, c.gapAtCommit, c.refUpdatedAt, c.resolveAfter, c.reasonHash])
  return { topic0: t0, topic1: t1, topic2: t2, topic3: t3, data, transaction_hash: txHash(tx) }
}

export function resolvedLog(callId: number, c: FakeCall, tx: number, resolver: Address = RESOLVER) {
  const [t0, t1, t2, t3] = encodeEventTopics({ abi: callLogAbi, eventName: 'CallResolved', args: { callId: BigInt(callId), author: c.author, marketId: c.marketId } })
  const data = encodeAbiParameters(parseAbiParameters('address, uint80, int128, uint40, uint8'), [resolver, c.resolvedRoundId, c.resolvedPrice, c.resolvedUpdatedAt, c.outcome])
  return { topic0: t0, topic1: t1, topic2: t2, topic3: t3, data, transaction_hash: txHash(tx) }
}

export interface FeedRound { readonly answer: bigint; readonly updatedAt: number }

export interface FakeGap { readonly gap: number; readonly paused?: boolean; readonly feedUpdatedAt: number }

export interface ChainState {
  /** CallLog.gapInfo per ticker; tickers without an entry revert. */
  gaps: Map<string, FakeGap>
  /** Per RPC URL, gaps that differ from `gaps` (a lying or lagging RPC). */
  gapsByUrl: Map<string, Map<string, FakeGap>>
  /** RPC URLs that fail every request. */
  downUrls: Set<string>
  calls: Map<number, FakeCall>
  /** Per feed (lower-case address): round number → round. The highest number is the latest. */
  feeds: Map<string, Map<number, FeedRound>>
  hypersync: { logs: unknown[]; nextBlock: number }
  /** JSON-RPC methods other than eth_call (eth_chainId, eth_sendRawTransaction…). */
  rpc: Record<string, (params: unknown[]) => unknown>
  /** Raw HyperSync request bodies and every JSON-RPC method called. */
  hypersyncBodies: unknown[]
  methods: string[]
}

export const feedOf = (ticker: string): string => (TICKERS.find((t) => t.ticker === ticker)?.feed ?? '').toLowerCase()

const GAP_INFO = parseAbiParameters('uint256, uint256, uint80, int256, uint256, uint256, bool, int256')

function answerGapInfo(state: ChainState, callData: Hex, url: string): Hex | null {
  const ticker = TICKERS.find((t) => encodeGapInfoCall(t.ticker) === callData)?.ticker
  const g = ticker ? (state.gapsByUrl.get(url)?.get(ticker) ?? state.gaps.get(ticker)) : undefined
  if (!g) return null
  const e18 = (n: number) => BigInt(Math.round(n * 1e6)) * 10n ** 12n
  return encodeAbiParameters(GAP_INFO, [e18(100 * (1 + g.gap)), e18(100), round(100), 10_000_000_000n, BigInt(g.feedUpdatedAt), 10n ** 18n, g.paused ?? false, e18(g.gap)])
}

function answerInner(state: ChainState, target: string, callData: Hex, url: string): Hex | null {
  if (target.toLowerCase() === CALL_LOG.toLowerCase()) {
    if (callData.startsWith('0x9f1dd763')) return answerGapInfo(state, callData, url)
    const { functionName, args } = decodeFunctionData({ abi: callLogAbi, data: callData })
    if (functionName !== 'getCall') return null
    const c = state.calls.get(Number(args[0]))
    return c ? encodeFunctionResult({ abi: callLogAbi, functionName: 'getCall', result: c }) : null
  }
  const feed = state.feeds.get(target.toLowerCase())
  if (!feed) return null
  const { functionName, args } = decodeFunctionData({ abi: feedRoundsAbi, data: callData })
  const n = functionName === 'latestRoundData' ? Math.max(...feed.keys()) : Number((args?.[0] as bigint) - PHASE)
  const r = feed.get(n)
  if (!r) return null
  return encodeFunctionResult({ abi: feedRoundsAbi, functionName, result: [round(n), r.answer, BigInt(r.updatedAt), BigInt(r.updatedAt), round(n)] })
}

function answerMulticall(state: ChainState, data: Hex, url: string): Hex {
  const { args } = decodeFunctionData({ abi: multicall3Abi, data })
  const calls = (args?.[0] ?? []) as readonly { target: Address; callData: Hex }[]
  return encodeAggregateResult(calls.map((c) => {
    const out = answerInner(state, c.target, c.callData, url)
    return out === null ? { success: false, returnData: '0x' } : { success: true, returnData: out }
  }))
}

export function newChain(): ChainState {
  return { gaps: new Map(), gapsByUrl: new Map(), downUrls: new Set(), calls: new Map(), feeds: new Map(), hypersync: { logs: [], nextBlock: 61_300_000 }, rpc: {}, hypersyncBodies: [], methods: [] }
}

/** Installs a fetch stand-in for HyperSync and JSON-RPC (eth_call to Multicall3, plus `state.rpc`). */
export function fetchFor(state: ChainState) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).replace(/\/$/, '')
    if (url.includes('hypersync')) {
      state.hypersyncBodies.push(JSON.parse(String(init?.body)))
      return new Response(JSON.stringify({ data: [{ logs: state.hypersync.logs }], next_block: state.hypersync.nextBlock }))
    }
    if (state.downUrls.has(url)) return new Response('down', { status: 503 })
    const body = JSON.parse(String(init?.body)) as { id: number; method: string; params: unknown[] } | { id: number; method: string; params: unknown[] }[]
    const one = (req: { id: number; method: string; params: unknown[] }) => {
      state.methods.push(req.method)
      if (req.method === 'eth_call') {
        const call = req.params[0] as { to: string; data?: Hex; input?: Hex }
        const data = (call.data ?? call.input) as Hex
        if (call.to.toLowerCase() === MULTICALL3.toLowerCase()) return { jsonrpc: '2.0', id: req.id, result: answerMulticall(state, data, url) }
      }
      const handler = state.rpc[req.method]
      if (!handler) return { jsonrpc: '2.0', id: req.id, error: { code: -32601, message: `fake chain: no ${req.method}` } }
      try {
        return { jsonrpc: '2.0', id: req.id, result: handler(req.params) }
      } catch (error) {
        return { jsonrpc: '2.0', id: req.id, error: { code: 3, message: (error as Error).message, data: (error as { data?: string }).data } }
      }
    }
    const reply = Array.isArray(body) ? body.map(one) : one(body)
    return new Response(JSON.stringify(reply), { headers: { "content-type": "application/json" } })
  }
}
