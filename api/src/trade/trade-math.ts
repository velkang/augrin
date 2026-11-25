import { BUILDER_CODE_SUFFIX, STOCK_DECIMALS, USDC, USDC_DECIMALS } from '@augrin/chain'
import type { Hex } from 'viem'
import type { TradeSide } from './trade-params'

export interface FeeAmount {
  readonly amount: bigint
  readonly token: string
}

export interface FillInput {
  readonly side: TradeSide
  readonly sellAmount: bigint
  readonly buyAmount: bigint
  /** Fees 0x reports (ours and its own); each is taken in USDC or in the stock. */
  readonly fees: readonly FeeAmount[]
}

const isUsdc = (token: string): boolean => token.toLowerCase() === USDC.toLowerCase()

/** Sum of fees in USDC (true) or in the stock (false). */
const feesIn = (fees: readonly FeeAmount[], usdc: boolean): bigint =>
  fees.filter((f) => isUsdc(f.token) === usdc).reduce((sum, f) => sum + f.amount, 0n)

/**
 * USDC per share the pool route actually gives, with 0x and Augrin fees taken out (so the pool fee and price
 * impact remain). null when nothing is filled.
 */
export function executionPrice({ side, sellAmount, buyAmount, fees }: FillInput): number | null {
  const usdcScale = 10 ** USDC_DECIMALS
  const stockScale = 10 ** STOCK_DECIMALS
  const usdcFees = feesIn(fees, true)
  const stockFees = feesIn(fees, false)
  const [usdcRaw, stockRaw] = side === 'buy'
    ? [sellAmount - usdcFees, buyAmount + stockFees]
    : [buyAmount + usdcFees, sellAmount - stockFees]
  if (usdcRaw <= 0n || stockRaw <= 0n) return null
  return Number(usdcRaw) / usdcScale / (Number(stockRaw) / stockScale)
}

/** How much worse than the pool's mid price the route is: positive = paying more (buy) or receiving less (sell). */
export const priceImpact = (side: TradeSide, execution: number, poolPrice: number): number =>
  side === 'buy' ? execution / poolPrice - 1 : 1 - execution / poolPrice

/** Appends Augrin's Builder Code (ERC-8021 data suffix) to swap calldata; idempotent. */
export function withBuilderCode(data: Hex): Hex {
  const suffix = BUILDER_CODE_SUFFIX.slice(2)
  return data.toLowerCase().endsWith(suffix.toLowerCase()) ? data : `${data}${suffix}`
}
