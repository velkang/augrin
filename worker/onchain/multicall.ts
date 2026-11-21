import type { Hex } from 'viem'
import { MULTICALL3, ONCHAIN_REGISTRY, type TickerConfig } from '../config/constants'
import { decodeAggregate3, encodeAggregate3, readBool, readInt, readUint, wordCount, type Aggregate3Call, type Aggregate3Result } from './abiWords'

export type Call3 = Aggregate3Call

export interface Slot0Read { readonly sqrtPriceX96: bigint; readonly tick: number }
export interface RoundRead { readonly roundId: bigint; readonly answer: bigint; readonly updatedAt: bigint }
export interface OracleParamsRead { readonly multiplier: bigint; readonly paused: boolean }

export interface TickerRead {
  readonly ticker: string
  readonly slot0: Slot0Read | null
  readonly round: RoundRead | null
  readonly oracle: OracleParamsRead | null
}

export interface Snapshot {
  readonly blockNumber: bigint
  readonly blockTimestamp: bigint
  readonly reads: readonly TickerRead[]
}

/** Function selectors (see abis.ts for the full signatures; tests check these against viem). */
const SEL = Object.freeze({
  getBlockNumber: '0x42cbb15c',
  getCurrentBlockTimestamp: '0x0f28c97d',
  slot0: '0x3850c7bd',
  latestRoundData: '0xfeaf968c',
  getOracleParams: '0xd4197e82',
} as const)

/** Minimum return words: Slipstream slot0 = 6, latestRoundData = 5, getOracleParams = 2. */
const WORDS = Object.freeze({ slot0: 6, round: 5, oracle: 2 })

const BLOCK_CALLS = 2
const CALLS_PER_TICKER = 3

const oracleParamsCall = (token: string): Hex => `${SEL.getOracleParams}${token.slice(2).toLowerCase().padStart(64, '0')}`

/** Call order: [blockNumber, blockTimestamp, then per ticker: slot0, latestRoundData, getOracleParams]. */
export function buildSnapshotCalls(tickers: readonly TickerConfig[]): readonly Call3[] {
  const blockCalls: Call3[] = [
    { target: MULTICALL3, allowFailure: false, callData: SEL.getBlockNumber },
    { target: MULTICALL3, allowFailure: false, callData: SEL.getCurrentBlockTimestamp },
  ]
  const tickerCalls = tickers.flatMap((t): Call3[] => [
    { target: t.pool, allowFailure: true, callData: SEL.slot0 },
    { target: t.feed, allowFailure: true, callData: SEL.latestRoundData },
    { target: ONCHAIN_REGISTRY, allowFailure: true, callData: oracleParamsCall(t.token) },
  ])
  return [...blockCalls, ...tickerCalls]
}

export function encodeSnapshotCall(tickers: readonly TickerConfig[]): Hex {
  return encodeAggregate3(buildSnapshotCalls(tickers))
}

/** Decode one sub-call; a failed, short or invalid read becomes null so one bad ticker never drops the batch. */
function safeDecode<T>(result: Aggregate3Result, minWords: number, decode: (data: Hex) => T): T | null {
  if (!result.success || wordCount(result.returnData) < minWords) return null
  try {
    return decode(result.returnData)
  } catch {
    return null
  }
}

const decodeSlot0 = (d: Hex): Slot0Read => ({ sqrtPriceX96: readUint(d, 0), tick: Number(readInt(d, 1)) })

const decodeRound = (d: Hex): RoundRead => ({ roundId: readUint(d, 0), answer: readInt(d, 1), updatedAt: readUint(d, 3) })

const decodeOracle = (d: Hex): OracleParamsRead => ({ multiplier: readUint(d, 0), paused: readBool(d, 1) })

export function decodeSnapshot(tickers: readonly TickerConfig[], data: Hex): Snapshot {
  const results = decodeAggregate3(data)
  const expected = BLOCK_CALLS + CALLS_PER_TICKER * tickers.length
  if (results.length !== expected) {
    throw new Error(`multicall: expected ${expected} results, got ${results.length}`)
  }
  const reads = tickers.map((t, i): TickerRead => {
    const at = BLOCK_CALLS + i * CALLS_PER_TICKER
    return {
      ticker: t.ticker,
      slot0: safeDecode(results[at], WORDS.slot0, decodeSlot0),
      round: safeDecode(results[at + 1], WORDS.round, decodeRound),
      oracle: safeDecode(results[at + 2], WORDS.oracle, decodeOracle),
    }
  })
  return { blockNumber: readUint(results[0].returnData, 0), blockTimestamp: readUint(results[1].returnData, 0), reads }
}
