import { describe, expect, it } from 'vitest'
import { normalizeAmount, quickAmounts, toUnits, unitsToText, validAmount } from '../src/lib/trade'
import { primaryButton, type ButtonInput } from '../src/lib/trade-button'

describe('normalizeAmount (Postel)', () => {
  it.each([
    ['$1,250', '1250'],
    [' 25 usdc', '25'],
    ['25USD', '25'],
    ['0.5', '0.5'],
  ])('%s → %s', (input, output) => {
    expect(normalizeAmount(input)).toBe(output)
  })

  it('feeds validation and units', () => {
    expect(validAmount('$10', 'buy')).toBeNull()
    expect(toUnits('$1,000', 'buy')).toBe('1000000000')
  })
})

describe('unitsToText', () => {
  it('writes the shortest exact decimal', () => {
    expect(unitsToText(150_000_000n, 8)).toBe('1.5')
    expect(unitsToText(676_283n, 8)).toBe('0.00676283')
    expect(unitsToText(5_000_000n, 6)).toBe('5')
  })
})

describe('quickAmounts', () => {
  it('offers dollar amounts for buys, plus Max with a USDC balance', () => {
    expect(quickAmounts('buy', null).map((q) => q.label)).toEqual(['$10', '$50', '$100'])
    expect(quickAmounts('buy', 12_345_678n).at(-1)).toEqual({ label: 'Max', amount: '12.345678' })
  })

  it('offers shares of the balance for sells, and nothing without one', () => {
    expect(quickAmounts('sell', 676_283n)).toEqual([
      { label: '25%', amount: '0.0016907' },
      { label: '50%', amount: '0.00338141' },
      { label: 'Max', amount: '0.00676283' },
    ])
    expect(quickAmounts('sell', 0n)).toEqual([])
  })
})

describe('primaryButton', () => {
  const base: ButtonInput = { connected: true, side: 'buy', symbol: 'NVDAc', amount: '10', amountError: null, flow: 'quoted', step: null, balanceShort: false }

  it.each([
    [{ connected: false }, 'Connect wallet', 'connect'],
    [{ amount: '' }, 'Enter an amount', 'none'],
    [{ amountError: 'USDC has 6 decimals' }, 'USDC has 6 decimals', 'none'],
    [{ flow: 'quoting' as const }, 'Getting the best price…', 'none'],
    [{ flow: 'error' as const }, 'Try again', 'none'],
    [{ balanceShort: true }, 'Not enough USDC', 'none'],
    [{ balanceShort: true, side: 'sell' as const }, 'Not enough NVDAc', 'none'],
    [{}, 'Buy NVDAc', 'trade'],
    [{ side: 'sell' as const }, 'Sell NVDAc', 'trade'],
    [{ flow: 'sending' as const }, 'Confirm in your wallet…', 'none'],
    [{ flow: 'sending' as const, step: 'approve' as const }, 'Step 1 of 2: approve in your wallet…', 'none'],
    [{ flow: 'sending' as const, step: 'swap' as const }, 'Step 2 of 2: confirm the swap…', 'none'],
    [{ flow: 'pending' as const, amount: '' }, 'Waiting for Base…', 'none'],
  ])('%o → %s', (override, label, action) => {
    expect(primaryButton({ ...base, ...override })).toEqual({ label, action })
  })
})
