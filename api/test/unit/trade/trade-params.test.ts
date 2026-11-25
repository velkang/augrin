import { describe, expect, it } from 'vitest'
import { parseTradeQuery } from '../../../src/trade/trade-params'

const TAKER = '0x1111111111111111111111111111111111111111'
const ok = { ticker: 'nvda', side: 'buy', amount: '100', taker: TAKER, declared: '1' }

describe('parseTradeQuery', () => {
  it('parses a buy in USDC units and a sell in stock units', () => {
    const buy = parseTradeQuery(ok)
    expect(buy).toMatchObject({ ok: true, value: { side: 'buy', sellAmount: 100_000_000n, taker: TAKER } })
    if (buy.ok) expect(buy.value.config.ticker).toBe('NVDA')
    const sell = parseTradeQuery({ ...ok, side: 'sell', amount: '0.12345678' })
    expect(sell).toMatchObject({ ok: true, value: { side: 'sell', sellAmount: 12_345_678n } })
  })

  it.each([
    [{ ...ok, ticker: 'XYZ' }, 'Unknown ticker'],
    [{ ...ok, side: 'short' }, 'side must be buy or sell'],
    [{ ...ok, amount: undefined }, 'amount must be a positive number'],
    [{ ...ok, amount: '-1' }, 'amount must be a positive number'],
    [{ ...ok, amount: '1e3' }, 'amount must be a positive number'],
    [{ ...ok, amount: '0' }, 'amount must be a positive number'],
    [{ ...ok, amount: '1.1234567' }, 'amount has too many decimals (USDC has 6)'],
    [{ ...ok, side: 'sell', amount: '1.123456789' }, 'amount has too many decimals (NVDAc has 8)'],
    [{ ...ok, amount: '0.5' }, 'Trades start at 1 USDC'],
    [{ ...ok, amount: '5000.01' }, 'Trades are limited to 5000 USDC for now'],
    [{ ...ok, taker: '0x123' }, 'taker must be a wallet address'],
    [{ ...ok, taker: '0x000000000000000000000000000000000000ffff' }, 'taker must be a wallet address'],
    [{ ...ok, declared: undefined }, 'Confirm that you are not a US person'],
  ])('rejects %o', (query, error) => {
    expect(parseTradeQuery(query)).toEqual({ ok: false, error })
  })
})
