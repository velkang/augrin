import { encodeFunctionResult, type Hex } from 'viem'
import { multicall3Abi, slipstreamPoolAbi, aggregatorV3Abi, onchainRegistryAbi } from './abis'
import { TICKERS } from './constants'

export const Q96 = 2n ** 96n
export const BLOCK_NUMBER = 39_000_000n
export const BLOCK_TIMESTAMP = 1_795_262_400n
export const ROUND_ID = (5n << 64n) + 1234n
export const MULTIPLIER = 1_000_540_000_000_000_000n
/** 500,000 USDC and 1,000 stock tokens in each pool (plus the ticker index in raw units). */
export const QUOTE_BALANCE = 500_000_000_000n
export const STOCK_BALANCE = 100_000_000_000n

type Result = { success: boolean; returnData: Hex }

const ok = (returnData: Hex): Result => ({ success: true, returnData })
const fail: Result = { success: false, returnData: '0x' }
const uintWord = (v: bigint): Hex => `0x${v.toString(16).padStart(64, '0')}`

export function tickerResults(index: number): Result[] {
  return [
    ok(encodeFunctionResult({ abi: slipstreamPoolAbi, functionName: 'slot0', result: [Q96 * BigInt(index + 1), -100 * index, 1, 100, 100, true] })),
    ok(encodeFunctionResult({ abi: aggregatorV3Abi, functionName: 'latestRoundData', result: [ROUND_ID + BigInt(index), 12_850_000_000n + BigInt(index), 1_795_200_000n, 1_795_200_000n + BigInt(index), ROUND_ID + BigInt(index)] })),
    ok(encodeFunctionResult({ abi: onchainRegistryAbi, functionName: 'getOracleParams', result: [MULTIPLIER, index === 3] })),
    ok(uintWord(QUOTE_BALANCE + BigInt(index))),
    ok(uintWord(STOCK_BALANCE + BigInt(index))),
  ]
}

export function blockResults(blockNumber: bigint = BLOCK_NUMBER): Result[] {
  return [
    ok(encodeFunctionResult({ abi: multicall3Abi, functionName: 'getBlockNumber', result: blockNumber })),
    ok(encodeFunctionResult({ abi: multicall3Abi, functionName: 'getCurrentBlockTimestamp', result: BLOCK_TIMESTAMP })),
  ]
}

export function encodeAggregateResult(results: Result[]): Hex {
  return encodeFunctionResult({ abi: multicall3Abi, functionName: 'aggregate3', result: results })
}

export function fullResults({ failTicker, blockNumber }: { failTicker?: number; blockNumber?: bigint } = {}): Hex {
  const perTicker = TICKERS.flatMap((_, i) => (i === failTicker ? [fail, fail, fail, fail, fail] : tickerResults(i)))
  return encodeAggregateResult([...blockResults(blockNumber), ...perTicker])
}

export const rpcResponse = (result: unknown) =>
  new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), { headers: { 'content-type': 'application/json' } })


/** A fetch stand-in for the recorder: eth_call gets `multicallHex`, eth_getLogs gets `logs`. */
export function rpcByMethod(multicallHex: Hex, logs: readonly unknown[] = []) {
  return async (_input: unknown, init?: RequestInit): Promise<Response> => {
    const { method } = JSON.parse(String(init?.body)) as { method: string }
    return rpcResponse(method === 'eth_getLogs' ? logs : multicallHex)
  }
}
