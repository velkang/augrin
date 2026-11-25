import { describe, expect, it } from 'vitest'
import { ALLOWANCE_HOLDER, AUGRIN_FEE_RECIPIENT, USDC } from '@augrin/chain'
import { fetchZeroExQuote, type ZeroExRequest } from '../../../src/trade/zerox'
import { execData, zeroExQuoteBody } from '../../fixtures/zerox-quote'

const STOCK = '0xb20000000000000000000078ee7ce2fe4908108c'
const TAKER = '0x1111111111111111111111111111111111111111'

function request(reply: () => Response, seen: { url?: string; headers?: Headers } = {}): ZeroExRequest {
  return {
    apiKey: 'zx-secret',
    sellToken: USDC,
    buyToken: STOCK,
    sellAmount: 100_000_000n,
    taker: TAKER,
    fetcher: async (url, init) => {
      seen.url = url
      seen.headers = new Headers(init.headers)
      return reply()
    },
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('fetchZeroExQuote', () => {
  it('asks for an allowance-holder quote with our fee in USDC and parses it', async () => {
    const seen: { url?: string; headers?: Headers } = {}
    const result = await fetchZeroExQuote(request(() => json(zeroExQuoteBody({ allowance: { actual: '0', spender: ALLOWANCE_HOLDER } })), seen))
    const url = new URL(seen.url ?? '')
    expect(url.pathname).toBe('/swap/allowance-holder/quote')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      chainId: '8453', sellAmount: '100000000', taker: TAKER, swapFeeBps: '25', swapFeeRecipient: AUGRIN_FEE_RECIPIENT, swapFeeToken: USDC, slippageBps: '100',
    })
    expect(seen.headers?.get('0x-api-key')).toBe('zx-secret')
    expect(seen.headers?.get('0x-version')).toBe('v2')
    expect(result).toEqual({
      ok: true,
      quote: {
        buyAmount: 75_000_000n,
        minBuyAmount: 74_250_000n,
        integratorFee: { amount: 250_000n, token: USDC },
        zeroExFee: { amount: 150_000n, token: USDC },
        allowanceShort: { actual: 0n },
        balanceShort: null,
        sources: ['Aero_Slipstream'],
        transaction: { to: ALLOWANCE_HOLDER, data: execData(USDC, '100000000'), gas: 310_000n },
      },
    })
  })

  it.each([
    [{ liquidityAvailable: false }, 'No route for this trade right now'],
    [{ to: '0x000000000000000000000000000000000000dEaD' }, '0x quote targets an unexpected contract'],
    [{ value: '1' }, '0x quote asks for ETH'],
    [{ sellAmount: '99000000' }, '0x quote sells a different amount'],
    [{ data: 'nothex' }, '0x quote is missing fields'],
    [{ buyAmount: '-1' }, '0x quote is missing fields'],
    [{ allowance: { actual: '0', spender: '0x000000000000000000000000000000000000dEaD' } }, '0x quote asks to approve an unexpected spender'],
    [{ buyToken: USDC }, '0x quote trades different tokens'],
    [{ data: execData(STOCK, '100000000') }, '0x quote moves a different token or amount'],
    [{ data: execData(USDC, '100000001') }, '0x quote moves a different token or amount'],
    [{ data: execData(USDC, '100000000', { operator: TAKER }) }, '0x quote has an unexpected operator'],
    [{ data: '0xdeadbeef00' }, '0x quote calls an unexpected function'],
    [{ minBuyAmount: '74000000' }, '0x quote allows more slippage than 1%'],
    [{ minBuyAmount: '75000001' }, '0x quote allows more slippage than 1%'],
  ])('refuses a quote with %o', async (override, error) => {
    expect(await fetchZeroExQuote(request(() => json(zeroExQuoteBody(override))))).toEqual({ ok: false, error })
  })

  it('refuses a quote without our fee', async () => {
    const body = { ...zeroExQuoteBody(), fees: { integratorFee: null, zeroExFee: null } }
    expect(await fetchZeroExQuote(request(() => json(body)))).toEqual({ ok: false, error: '0x quote is missing the Augrin fee' })
  })

  it('reports 0x errors briefly and never the key', async () => {
    const result = await fetchZeroExQuote(request(() => json({ name: 'INPUT_INVALID', message: 'sellAmount too small' }, 400)))
    expect(result).toEqual({ ok: false, error: '0x quote failed (400 INPUT_INVALID): sellAmount too small' })
    const down = await fetchZeroExQuote(request(() => new Response('<html>', { status: 502 })))
    expect(down).toEqual({ ok: false, error: '0x quote failed (502)' })
    const thrown = await fetchZeroExQuote({ ...request(() => json({})), fetcher: async () => { throw new Error('zx-secret leaked?') } })
    expect(thrown).toEqual({ ok: false, error: '0x did not answer' })
  })
})
