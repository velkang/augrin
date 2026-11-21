const Q192 = 2n ** 192n
const E18 = 10n ** 18n

export interface PoolPriceInput {
  readonly sqrtPriceX96: bigint
  readonly decimals0: number
  readonly decimals1: number
  /** true if the asset being priced (the stock) is token0; the other token is the quote (USDC). */
  readonly baseIsToken0: boolean
}

const pow10 = (n: number): bigint => 10n ** BigInt(n)

/**
 * Human price of the base token in quote tokens, as an 18-decimal fixed-point bigint.
 * sqrtPriceX96² / 2^192 = raw token1 per raw token0.
 */
export function poolPriceE18({ sqrtPriceX96, decimals0, decimals1, baseIsToken0 }: PoolPriceInput): bigint {
  if (sqrtPriceX96 <= 0n) {
    throw new Error('sqrtPriceX96 must be positive')
  }
  const ratio = sqrtPriceX96 * sqrtPriceX96
  // base token0: price = ratio / Q192 * 10^(d0 - d1); base token1: price = Q192 / ratio * 10^(d1 - d0)
  const [num, den] = baseIsToken0 ? [ratio, Q192] : [Q192, ratio]
  const shift = baseIsToken0 ? decimals0 - decimals1 : decimals1 - decimals0
  return shift >= 0 ? (num * E18 * pow10(shift)) / den : (num * E18) / (den * pow10(-shift))
}

/** Fixed-point bigint with `decimals` places → number (for display / REAL columns). */
export function fixedToNumber(value: bigint, decimals: number): number {
  const scale = pow10(decimals)
  const whole = value / scale
  const frac = value % scale
  return Number(whole) + Number(frac) / Number(scale)
}

export const e18ToNumber = (value: bigint): number => fixedToNumber(value, 18)
