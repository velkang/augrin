import { decodeFunctionResult, encodeFunctionData, type Address, type Hex } from 'viem'
import { aggregatorV3Abi, multicall3Abi, onchainRegistryAbi, slipstreamPoolAbi } from './abis'
import { MULTICALL3, ONCHAIN_REGISTRY, type TickerConfig } from '../config/constants'

export interface Call3 {
  readonly target: Address
  readonly allowFailure: boolean
  readonly callData: Hex
}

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

const BLOCK_CALLS = 2
const CALLS_PER_TICKER = 3

const SLOT0 = encodeFunctionData({ abi: slipstreamPoolAbi, functionName: 'slot0' })
const LATEST_ROUND = encodeFunctionData({ abi: aggregatorV3Abi, functionName: 'latestRoundData' })

/** Call order: [blockNumber, blockTimestamp, then per ticker: slot0, latestRoundData, getOracleParams]. */
export function buildSnapshotCalls(tickers: readonly TickerConfig[]): readonly Call3[] {
  const blockCalls: Call3[] = [
    { target: MULTICALL3, allowFailure: false, callData: encodeFunctionData({ abi: multicall3Abi, functionName: 'getBlockNumber' }) },
    { target: MULTICALL3, allowFailure: false, callData: encodeFunctionData({ abi: multicall3Abi, functionName: 'getCurrentBlockTimestamp' }) },
  ]
  const tickerCalls = tickers.flatMap((t): Call3[] => [
    { target: t.pool, allowFailure: true, callData: SLOT0 },
    { target: t.feed, allowFailure: true, callData: LATEST_ROUND },
    {
      target: ONCHAIN_REGISTRY,
      allowFailure: true,
      callData: encodeFunctionData({ abi: onchainRegistryAbi, functionName: 'getOracleParams', args: [t.token] }),
    },
  ])
  return [...blockCalls, ...tickerCalls]
}

export function encodeSnapshotCall(tickers: readonly TickerConfig[]): Hex {
  return encodeFunctionData({ abi: multicall3Abi, functionName: 'aggregate3', args: [buildSnapshotCalls(tickers)] })
}

type RawResult = { readonly success: boolean; readonly returnData: Hex }

/** Decode one sub-call; a failed or undecodable read becomes null so one bad ticker never drops the batch. */
function safeDecode<T>(result: RawResult, decode: (data: Hex) => T): T | null {
  if (!result.success || result.returnData === '0x') return null
  try {
    return decode(result.returnData)
  } catch {
    return null
  }
}

const decodeSlot0 = (data: Hex): Slot0Read => {
  const [sqrtPriceX96, tick] = decodeFunctionResult({ abi: slipstreamPoolAbi, functionName: 'slot0', data })
  return { sqrtPriceX96, tick }
}

const decodeRound = (data: Hex): RoundRead => {
  const [roundId, answer, , updatedAt] = decodeFunctionResult({ abi: aggregatorV3Abi, functionName: 'latestRoundData', data })
  return { roundId, answer, updatedAt }
}

const decodeOracle = (data: Hex): OracleParamsRead => {
  const [multiplier, paused] = decodeFunctionResult({ abi: onchainRegistryAbi, functionName: 'getOracleParams', data })
  return { multiplier, paused }
}

const decodeUint = (functionName: 'getBlockNumber' | 'getCurrentBlockTimestamp', result: RawResult): bigint =>
  decodeFunctionResult({ abi: multicall3Abi, functionName, data: result.returnData })

export function decodeSnapshot(tickers: readonly TickerConfig[], data: Hex): Snapshot {
  const results = decodeFunctionResult({ abi: multicall3Abi, functionName: 'aggregate3', data })
  const expected = BLOCK_CALLS + CALLS_PER_TICKER * tickers.length
  if (results.length !== expected) {
    throw new Error(`multicall: expected ${expected} results, got ${results.length}`)
  }
  const reads = tickers.map((t, i): TickerRead => {
    const at = BLOCK_CALLS + i * CALLS_PER_TICKER
    return {
      ticker: t.ticker,
      slot0: safeDecode(results[at], decodeSlot0),
      round: safeDecode(results[at + 1], decodeRound),
      oracle: safeDecode(results[at + 2], decodeOracle),
    }
  })
  return {
    blockNumber: decodeUint('getBlockNumber', results[0]),
    blockTimestamp: decodeUint('getCurrentBlockTimestamp', results[1]),
    reads,
  }
}
