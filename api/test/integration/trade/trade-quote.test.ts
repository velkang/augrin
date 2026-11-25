import { afterEach, describe, expect, it, vi } from 'vitest'
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test'
import {
  ALLOWANCE_HOLDER, BUILDER_CODE_SUFFIX, MULTICALL3, multicall3Abi, POLICY_REGISTRY, TICKERS, USDC,
} from '@augrin/chain'
import { encodeAggregateResult } from '@augrin/chain/testing'
import { decodeFunctionData, encodeAbiParameters, parseAbi, parseAbiParameters, type Address, type Hex } from 'viem'
import worker from '../../../src/index'
import { COUNTRY_HEADER, limiterKey } from '../../../src/trade/trade-route'
import { execData, zeroExQuoteBody } from '../../fixtures/zerox-quote'

const NVDA = TICKERS.find((t) => t.ticker === 'NVDA')!
const TAKER: Address = '0x1111111111111111111111111111111111111111'
const policyAbi = parseAbi(['function policyId(bytes32) view returns (uint64)', 'function isAuthorized(uint64, address) view returns (bool)'])

interface Fake {
  /** Pool mid price (USDC per share). */
  poolPrice: number
  /** Accounts isAuthorized answers false for. */
  blocked: Set<string>
  policyReadFails: boolean
  zeroEx: () => Response
  /** eth_call of the swap from the taker: undefined = success, else a revert message. */
  simulationRevert?: string
  zeroExUrls: string[]
  simulated: number
}

let fake: Fake

/** sqrtPriceX96 for a USDC(token0, 6 dp) / stock(token1, 8 dp) pool at `price` USDC per share. */
const sqrtPriceOf = (price: number): bigint => BigInt(Math.round(Math.sqrt(100 / price) * 2 ** 48)) * 2n ** 48n

function answer(target: string, data: Hex): Hex | null {
  if (target.toLowerCase() === NVDA.pool.toLowerCase()) {
    return encodeAbiParameters(parseAbiParameters('uint160, int24, uint16, uint16, uint16, bool'), [sqrtPriceOf(fake.poolPrice), 0, 0, 1, 1, true])
  }
  const { functionName, args } = decodeFunctionData({ abi: policyAbi, data })
  if (functionName === 'policyId') return fake.policyReadFails ? null : encodeAbiParameters(parseAbiParameters('uint64'), [5n])
  const account = String(args[1]).toLowerCase()
  return target.toLowerCase() === POLICY_REGISTRY.toLowerCase() ? encodeAbiParameters(parseAbiParameters('bool'), [!fake.blocked.has(account)]) : null
}

function rpc(body: { id: number; params: [{ to: string; data: Hex; from?: string }] }) {
  const call = body.params[0]
  if (call.to.toLowerCase() === MULTICALL3.toLowerCase()) {
    const { args } = decodeFunctionData({ abi: multicall3Abi, data: call.data })
    const calls = (args?.[0] ?? []) as readonly { target: Address; callData: Hex }[]
    const results = calls.map((c) => {
      const out = answer(c.target, c.callData)
      return out === null ? { success: false, returnData: '0x' as Hex } : { success: true, returnData: out }
    })
    return { jsonrpc: '2.0', id: body.id, result: encodeAggregateResult(results) }
  }
  fake.simulated += 1
  if (call.to.toLowerCase() !== ALLOWANCE_HOLDER.toLowerCase() || call.from !== TAKER || !call.data.endsWith(BUILDER_CODE_SUFFIX.slice(2))) {
    return { jsonrpc: '2.0', id: body.id, error: { code: -32000, message: 'unexpected simulation' } }
  }
  return fake.simulationRevert
    ? { jsonrpc: '2.0', id: body.id, error: { code: 3, message: `execution reverted: ${fake.simulationRevert}` } }
    : { jsonrpc: '2.0', id: body.id, result: '0x' }
}

function install(o: Partial<Fake> = {}) {
  fake = { poolPrice: 132, blocked: new Set(), policyReadFails: false, zeroEx: () => Response.json(zeroExQuoteBody()), zeroExUrls: [], simulated: 0, ...o }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.startsWith('https://api.0x.org/')) {
      fake.zeroExUrls.push(url)
      return fake.zeroEx()
    }
    if (url.startsWith('https://rpc.test')) return Response.json(rpc(JSON.parse(String(init?.body))))
    return new Response('down', { status: 503 })
  })
}

afterEach(() => vi.restoreAllMocks())

/** The real limiter binding is replaced: these tests share one IP key and would hit its 20/min limit. */
const keyed = { ...env, ZEROX_API_KEY: 'zx-test', TRADE_LIMITER: undefined } as Env

async function quote(query: Record<string, string>, o: { country?: string; cf?: Record<string, unknown>; envOverride?: Env } = {}) {
  const params = new URLSearchParams({ ticker: 'NVDA', side: 'buy', amount: '100', taker: TAKER, declared: '1', ...query })
  // A visitor from Germany unless the test says otherwise; country '' = none sent.
  const country = o.country ?? 'DE'
  const headers = country ? { [COUNTRY_HEADER]: country } : undefined
  const request = new Request(`https://augrin.test/api/trade/quote?${params}`, { headers, ...(o.cf ? { cf: o.cf } : {}) } as RequestInit)
  const ctx = createExecutionContext()
  const res = await worker.fetch(request, o.envOverride ?? keyed, ctx)
  await waitOnExecutionContext(ctx)
  return { status: res.status, cache: res.headers.get('cache-control'), body: (await res.json()) as { success: boolean; data?: Record<string, unknown>; error?: string } }
}

describe('GET /api/trade/quote', () => {
  it('returns a buy with our fee, the Builder Code, an approval step and no simulation before approval', async () => {
    install({ zeroEx: () => Response.json(zeroExQuoteBody({ allowance: { actual: '0', spender: ALLOWANCE_HOLDER } })) })
    const { status, cache, body } = await quote({})
    expect(status).toBe(200)
    expect(cache).toBe('no-store')
    const data = body.data!
    expect(data).toMatchObject({
      ticker: 'NVDA', symbol: 'NVDAc', side: 'buy', sellToken: USDC, buyToken: NVDA.token, sellAmount: '100000000', buyAmount: '75000000',
      fees: { augrin: '250000', zeroEx: { amount: '150000', token: USDC } }, maxImpact: 0.03, simulation: 'skipped', balanceShort: false, builderCode: 'bc_8dea9cyv',
      approval: { token: USDC, spender: ALLOWANCE_HOLDER, amount: '100000000' },
    })
    expect(data.tx).toMatchObject({ to: ALLOWANCE_HOLDER, value: '0', gas: '310000', data: `${execData(USDC, '100000000')}${BUILDER_CODE_SUFFIX.slice(2)}` })
    expect(data.executionPrice as number).toBeCloseTo(99.6 / 0.75, 6)
    expect(data.priceImpact as number).toBeCloseTo(99.6 / 0.75 / 132 - 1, 4)
    expect(fake.simulated).toBe(0)
  })

  it('simulates once approval and balance are in place', async () => {
    install()
    const { body } = await quote({})
    expect(body.data).toMatchObject({ simulation: 'ok', approval: null })
    expect(fake.simulated).toBe(1)
  })

  it('refuses a swap that would revert onchain', async () => {
    install({ simulationRevert: 'PolicyForbids' })
    const { status, body } = await quote({})
    expect(status).toBe(422)
    expect(body.error).toBe('This trade would fail onchain: execution reverted: PolicyForbids')
  })

  it('quotes a sell of stock for USDC and checks the taker and AllowanceHolder', async () => {
    install({
      zeroEx: () => Response.json(zeroExQuoteBody({ sellToken: NVDA.token, buyToken: USDC, sellAmount: '50000000', buyAmount: '65600000', minBuyAmount: '64944000', integratorFee: '165000', zeroExFee: '99000' })),
    })
    const { status, body } = await quote({ side: 'sell', amount: '0.5' })
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ side: 'sell', sellToken: NVDA.token, buyToken: USDC, sellAmount: '50000000' })
    expect(new URL(fake.zeroExUrls[0]).searchParams.get('sellToken')).toBe(NVDA.token)

    install({ blocked: new Set([ALLOWANCE_HOLDER.toLowerCase()]) })
    expect((await quote({ side: 'sell', amount: '0.5' })).body.error).toBe("NVDAc's transfer rules don't allow the 0x router to move it")
  })

  it('refuses a wallet the token blocks, before asking 0x', async () => {
    install({ blocked: new Set([TAKER.toLowerCase()]) })
    const { status, body } = await quote({})
    expect(status).toBe(422)
    expect(body.error).toBe("NVDAc's transfer rules don't allow this wallet to receive it")
    expect(fake.zeroExUrls).toEqual([])
    install({ policyReadFails: true })
    expect((await quote({})).body.error).toBe("Couldn't read NVDAc's transfer rules; try again")
  })

  it('refuses price impact above 3% and sells worth more than the cap', async () => {
    install({ poolPrice: 120 })
    const high = await quote({})
    expect(high.status).toBe(422)
    expect(high.body.error).toMatch(/^Price impact is 10\.67%, above the 3\.00% limit; try a smaller amount$/)
    install()
    const big = await quote({ side: 'sell', amount: '40' })
    expect(big.body.error).toBe('Trades are limited to 5000 USDC for now')
  })

  it('passes 0x refusals through', async () => {
    install({ zeroEx: () => Response.json(zeroExQuoteBody({ liquidityAvailable: false })) })
    expect(await quote({})).toMatchObject({ status: 422, body: { error: 'No route for this trade right now' } })
    install({ zeroEx: () => Response.json({ name: 'INTERNAL', message: 'oops' }, { status: 500 }) })
    expect(await quote({})).toMatchObject({ status: 502, body: { error: '0x quote failed (500 INTERNAL): oops' } })
  })

  it('blocks the US by Cloudflare country, and trusts the web header only without cf', async () => {
    install()
    expect(await quote({}, { country: 'US' })).toMatchObject({ status: 403, body: { error: "Trading isn't available in the United States" } })
    expect((await quote({}, { country: 'pr' })).status).toBe(403)
    expect((await quote({}, { cf: { country: 'US' } })).status).toBe(403)
    expect((await quote({}, { cf: { country: 'DE' }, country: 'US' })).status).toBe(200)
    expect(fake.zeroExUrls).toHaveLength(1)
  })

  it('fails closed when the country is unknown, Tor or missing', async () => {
    install()
    const where = { status: 403, body: { error: "Trading isn't available from your location" } }
    expect(await quote({}, { country: '' })).toMatchObject(where)
    expect(await quote({}, { cf: { asn: 1 } })).toMatchObject(where)
    expect(await quote({}, { country: 'T1' })).toMatchObject(where)
    expect(await quote({}, { country: 'XX' })).toMatchObject(where)
    expect(fake.zeroExUrls).toEqual([])
  })

  it('keys the rate limit by IPv4 address or IPv6 /64', () => {
    expect(limiterKey('203.0.113.9')).toBe('203.0.113.9')
    expect(limiterKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64')
    expect(limiterKey(undefined)).toBe('unknown')
  })

  it('validates input and needs the 0x key', async () => {
    install()
    expect(await quote({ declared: '0' })).toMatchObject({ status: 400, body: { error: 'Confirm that you are not a US person' } })
    expect(await quote({}, { envOverride: env as Env })).toMatchObject({ status: 503, body: { error: 'Trading is not set up yet' } })
  })

  it('rate-limits per IP when the limiter is bound', async () => {
    install()
    const limited = { ...keyed, TRADE_LIMITER: { limit: async () => ({ success: false }) } } as unknown as Env
    expect(await quote({}, { envOverride: limited })).toMatchObject({ status: 429, body: { error: 'Too many quotes; wait a minute' } })
  })
})
