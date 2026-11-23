import type { Hex } from 'viem'
import { readInt, wordCount } from './abi-words'
import { USDC_DECIMALS, type TickerConfig } from './constants'
import { fixedToNumber } from './price'
import type { RawLog } from './rpc'

/** keccak256("Swap(address,address,int256,int256,uint160,uint128,int24)"): Slipstream and Uniswap v3 pools. */
export const SWAP_TOPIC: Hex = '0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67'

/** Swap data words: amount0, amount1, sqrtPriceX96, liquidity, tick. */
const SWAP_WORDS = 5

export interface SwapVolume {
  /** Sum of the USDC side of every swap, either direction. */
  readonly volumeUsd: number
  readonly count: number
}

const abs = (n: bigint): bigint => (n < 0n ? -n : n)

function quoteAmount(log: RawLog, quoteIsToken0: boolean): bigint | null {
  if (log.topics[0] !== SWAP_TOPIC || wordCount(log.data) < SWAP_WORDS) return null
  return abs(readInt(log.data, quoteIsToken0 ? 0 : 1))
}

/** Swap volume in USDC per ticker (every ticker present, 0 when it had no swaps). All pools quote in USDC. */
export function swapVolumes(tickers: readonly TickerConfig[], logs: readonly RawLog[]): ReadonlyMap<string, SwapVolume> {
  return new Map(
    tickers.map((t) => {
      const pool = t.pool.toLowerCase()
      const amounts = logs
        .filter((log) => log.address.toLowerCase() === pool)
        .map((log) => quoteAmount(log, !t.stockIsToken0))
        .filter((a): a is bigint => a !== null)
      const total = amounts.reduce((sum, a) => sum + a, 0n)
      return [t.ticker, { volumeUsd: fixedToNumber(total, USDC_DECIMALS), count: amounts.length }]
    }),
  )
}
