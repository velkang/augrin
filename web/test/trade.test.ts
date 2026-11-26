import { describe, expect, it } from 'vitest'
import { decodeFunctionData, erc20Abi } from 'viem'
import { ALLOWANCE_HOLDER as CHAIN_HOLDER, BUILDER_CODE_SUFFIX, USDC as CHAIN_USDC } from '@augrin/chain'
import { ALLOWANCE_HOLDER, batchWith, formatUnits, isQuoteFresh, quoteMismatch, quotePath, quoteRows, swapCalls, swapGas, toUnits, USDC as WEB_USDC, validAmount, BUILDER_CODE_SUFFIX as WEB_SUFFIX } from '../src/lib/trade'
import type { TradeQuote } from '../src/lib/types'

const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
const NVDA = '0xb20000000000000000000078ee7ce2fe4908108c'
const HOLDER = '0x0000000000001fF3684f28c67538d4D072C22734'
const TAKER = '0x1111111111111111111111111111111111111111'

const quote = (o: Partial<TradeQuote> = {}): TradeQuote => ({
  ticker: 'NVDA', symbol: 'NVDAc', side: 'buy', sellToken: USDC, buyToken: NVDA, sellAmount: '10000000', buyAmount: '6784885', minBuyAmount: '6717036',
  fees: { augrin: '25000', zeroEx: { amount: '15000', token: USDC } }, poolPrice: 146.6678, executionPrice: 146.7969, priceImpact: 0.00088, maxImpact: 0.03,
  approval: { token: USDC, spender: HOLDER, amount: '10000000' }, balanceShort: false, simulation: 'skipped', sources: ['BaiBai'], builderCode: 'bc_8dea9cyv',
  tx: { to: HOLDER, data: '0x2213bc0b00', value: '0', gas: '296010' }, ...o,
})

describe('validAmount', () => {
  it('accepts plain decimals within the token precision', () => {
    expect(validAmount('100', 'buy')).toBeNull()
    expect(validAmount('0.12345678', 'sell')).toBeNull()
    expect(validAmount('', 'buy')).toBe('Enter an amount')
    expect(validAmount('1,5', 'buy')).toBe('Enter a number like 25 or 0.5')
    expect(validAmount('0', 'buy')).toBe('Enter an amount above zero')
    expect(validAmount('1.1234567', 'buy')).toBe('USDC has 6 decimals')
    expect(validAmount('1.123456789', 'sell')).toBe('Stock tokens have 8 decimals')
  })
})

describe('quotePath', () => {
  it('builds the API query with the declaration', () => {
    expect(quotePath({ ticker: 'NVDA', side: 'sell', amount: '0.5', taker: TAKER })).toBe(`/api/trade/quote?ticker=NVDA&side=sell&amount=0.5&taker=${TAKER}&declared=1`)
  })
})

describe('formatUnits', () => {
  it('trims to a readable number of decimals', () => {
    expect(formatUnits('6784885', 8, 6)).toBe('0.067849')
    expect(formatUnits('10000000', 6, 2)).toBe('10.00')
    expect(formatUnits('123456789012', 6, 2)).toBe('123,456.79')
  })
})

describe('quoteRows', () => {
  it('lists what the user pays, gets and is charged, for a buy', () => {
    expect(quoteRows(quote())).toEqual([
      { label: 'You pay', value: '10.00 USDC' },
      { label: 'You get (estimate)', value: '0.067849 NVDAc' },
      { label: 'At least', value: '0.067170 NVDAc' },
      { label: 'Price per share', value: '$146.80 (pool $146.67)' },
      { label: 'Price impact', value: '0.09% (limit 3%)' },
      { label: 'Fees', value: '0.03 USDC Augrin (0.25%) + 0.02 USDC 0x' },
      { label: 'Route', value: 'BaiBai via 0x' },
    ])
  })

  it('shows a sell in shares and USDC', () => {
    const rows = quoteRows(quote({ side: 'sell', sellToken: NVDA, buyToken: USDC, sellAmount: '50000000', buyAmount: '65600000', minBuyAmount: '64944000', fees: { augrin: '165000', zeroEx: { amount: '10000', token: NVDA } } }))
    expect(rows.slice(0, 3)).toEqual([
      { label: 'You sell', value: '0.500000 NVDAc' },
      { label: 'You get (estimate)', value: '65.60 USDC' },
      { label: 'At least', value: '64.94 USDC' },
    ])
    expect(rows[5]).toEqual({ label: 'Fees', value: '0.17 USDC Augrin (0.25%) + 0.000100 NVDAc 0x' })
  })
})

describe('swapCalls', () => {
  it('approves exactly the sell amount, then swaps', () => {
    const calls = swapCalls(quote())
    expect(calls).toHaveLength(2)
    expect(calls[0].to).toBe(USDC)
    const approve = decodeFunctionData({ abi: erc20Abi, data: calls[0].data })
    expect(approve).toEqual({ functionName: 'approve', args: [HOLDER, 10_000_000n] })
    expect(calls[1]).toEqual({ to: HOLDER, data: '0x2213bc0b00', value: 0n })
  })

  it('only swaps when no approval is needed', () => {
    expect(swapCalls(quote({ approval: null }))).toEqual([{ to: HOLDER, data: '0x2213bc0b00', value: 0n }])
  })
})

describe('isQuoteFresh', () => {
  it('expires quotes after 30 seconds', () => {
    expect(isQuoteFresh(1_000, 30_999)).toBe(true)
    expect(isQuoteFresh(1_000, 31_001)).toBe(false)
  })
})

describe('pinned constants', () => {
  it('match the chain package', () => {
    expect(WEB_SUFFIX).toBe(BUILDER_CODE_SUFFIX)
    expect(ALLOWANCE_HOLDER).toBe(CHAIN_HOLDER)
    expect(WEB_USDC).toBe(CHAIN_USDC)
  })
})

describe('toUnits and swapGas', () => {
  it('converts typed amounts and adds 30% gas headroom', () => {
    expect(toUnits('10', 'buy')).toBe('10000000')
    expect(toUnits(' 0.5 ', 'sell')).toBe('50000000')
    expect(swapGas(quote())).toBe(384_813n)
    expect(swapGas(quote({ tx: { to: HOLDER, data: '0x00', value: '0', gas: null } }))).toBeUndefined()
  })
})

describe('quoteMismatch', () => {
  const typed = { ticker: 'NVDA', side: 'buy' as const, amount: '10' }
  it('accepts the quote for what was typed', () => {
    expect(quoteMismatch(quote(), typed)).toBeNull()
  })

  it.each([
    [{ ...typed, amount: '11' }, {}],
    [{ ...typed, side: 'sell' as const }, {}],
    [{ ...typed, ticker: 'TSLA' }, {}],
    [typed, { sellToken: NVDA as `0x${string}` }],
  ])('rejects a quote for another trade (%o)', (request, override) => {
    expect(quoteMismatch(quote(override), request)).toBe("This quote doesn't match your trade. Get a new quote.")
  })

  it.each([
    { tx: { to: TAKER as `0x${string}`, data: '0x00' as `0x${string}`, value: '0' as const, gas: null } },
    { approval: { token: USDC as `0x${string}`, spender: TAKER as `0x${string}`, amount: '10000000' } },
    { approval: { token: USDC as `0x${string}`, spender: HOLDER as `0x${string}`, amount: '99999999999' } },
  ])('rejects unexpected targets or approvals', (override) => {
    expect(quoteMismatch(quote(override), typed)).toBe('This quote points at an unexpected contract. Nothing was sent.')
  })
})

describe('batchWith', () => {
  it('batches only for Base Account; other wallets send plain transactions with our gas limit', () => {
    expect(batchWith('baseAccount')).toBe(true)
    expect(batchWith('injected')).toBe(false)
    expect(batchWith('io.metamask')).toBe(false)
    expect(batchWith('walletConnect')).toBe(false)
    expect(batchWith(undefined)).toBe(false)
  })
})
