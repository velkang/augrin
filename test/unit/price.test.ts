import { describe, expect, it } from 'vitest'
import { poolPriceE18, e18ToNumber } from '../../worker/onchain/price'

const Q96 = 2n ** 96n

describe('poolPriceE18', () => {
  it('prices the stock in USDC when the stock is token1 (USDC 6 dp, stock 8 dp)', () => {
    // raw token1/token0 = 1 → 1 stock unit (1e8) per 1 USDC unit (1e6) → 100 USDC per stock
    const price = poolPriceE18({ sqrtPriceX96: Q96, decimals0: 6, decimals1: 8, baseIsToken0: false })
    expect(price).toBe(100n * 10n ** 18n)
  })

  it('inverts the ratio when the stock is token1 and sqrtPrice is 2x', () => {
    const price = poolPriceE18({ sqrtPriceX96: 2n * Q96, decimals0: 6, decimals1: 8, baseIsToken0: false })
    expect(price).toBe(25n * 10n ** 18n)
  })

  it('prices the stock in USDC when the stock is token0 (stock 8 dp, USDC 6 dp)', () => {
    const price = poolPriceE18({ sqrtPriceX96: Q96, decimals0: 8, decimals1: 6, baseIsToken0: true })
    expect(price).toBe(100n * 10n ** 18n)
  })

  it('handles a negative decimal shift when the stock is token0', () => {
    // stock 6 dp, quote 8 dp: raw 4 → 4 * 10^(6-8) = 0.04
    const price = poolPriceE18({ sqrtPriceX96: 2n * Q96, decimals0: 6, decimals1: 8, baseIsToken0: true })
    expect(price).toBe(4n * 10n ** 16n)
  })

  it('matches a real NVDAc/USDC slot0 reading to within a cent', () => {
    // raw = 1/128.5 * 100 → sqrt ≈ 0.882162 * 2^96
    const sqrt = BigInt(Math.round(Math.sqrt(100 / 128.5) * 1e15)) * Q96 / 10n ** 15n
    const price = e18ToNumber(poolPriceE18({ sqrtPriceX96: sqrt, decimals0: 6, decimals1: 8, baseIsToken0: false }))
    expect(price).toBeCloseTo(128.5, 2)
  })

  it('throws on a zero price (uninitialised pool)', () => {
    expect(() => poolPriceE18({ sqrtPriceX96: 0n, decimals0: 6, decimals1: 8, baseIsToken0: false })).toThrow(/sqrtPriceX96/)
  })
})

describe('e18ToNumber', () => {
  it('converts fixed-point values to numbers', () => {
    expect(e18ToNumber(1234567n * 10n ** 15n)).toBe(1234.567)
    expect(e18ToNumber(0n)).toBe(0)
  })
})
