import { describe, expect, it } from 'vitest'
import { BUILDER_CODE_SUFFIX, USDC } from '@augrin/chain'
import { executionPrice, priceImpact, withBuilderCode } from '../../../src/trade/trade-math'

const STOCK = '0xb20000000000000000000078ee7ce2fe4908108c'

describe('executionPrice', () => {
  it('prices a buy net of USDC fees taken from the sell side', () => {
    // 100 USDC in, 0.40 USDC fees → 99.60 USDC buys 0.75 stock = 132.8 per share
    const price = executionPrice({ side: 'buy', sellAmount: 100_000_000n, buyAmount: 75_000_000n, fees: [{ amount: 400_000n, token: USDC }] })
    expect(price).toBeCloseTo(132.8, 9)
  })

  it('adds back fees taken in the bought token', () => {
    const price = executionPrice({ side: 'buy', sellAmount: 100_000_000n, buyAmount: 74_000_000n, fees: [{ amount: 1_000_000n, token: STOCK }] })
    expect(price).toBeCloseTo(100 / 0.75, 9)
  })

  it('prices a sell gross of USDC fees taken from the proceeds', () => {
    // 0.5 stock out, 66 USDC received + 0.40 fees = 66.40 / 0.5 = 132.8
    const price = executionPrice({ side: 'sell', sellAmount: 50_000_000n, buyAmount: 66_000_000n, fees: [{ amount: 400_000n, token: USDC.toLowerCase() }] })
    expect(price).toBeCloseTo(132.8, 9)
  })

  it('is null for an empty fill', () => {
    expect(executionPrice({ side: 'buy', sellAmount: 1n, buyAmount: 0n, fees: [] })).toBeNull()
  })
})

describe('priceImpact', () => {
  it('is positive when a buy pays above the pool price and a sell receives below it', () => {
    expect(priceImpact('buy', 102, 100)).toBeCloseTo(0.02, 12)
    expect(priceImpact('sell', 98, 100)).toBeCloseTo(0.02, 12)
    expect(priceImpact('buy', 99, 100)).toBeCloseTo(-0.01, 12)
  })
})

describe('withBuilderCode', () => {
  it('appends the ERC-8021 suffix once', () => {
    const data = withBuilderCode('0xabcdef')
    expect(data).toBe(`0xabcdef${BUILDER_CODE_SUFFIX.slice(2)}`)
    expect(withBuilderCode(data)).toBe(data)
  })
})
