import { ALLOWANCE_HOLDER, BUILDER_CODE, USDC, type Fetcher } from '@augrin/chain'
import type { Address, Hex } from 'viem'
import { TRADE_MAX_IMPACT } from '../config'
import { readMarketChecks, simulateSwap, type Simulation } from './trade-checks'
import { executionPrice, priceImpact, withBuilderCode, type FeeAmount } from './trade-math'
import { sellValueError, type TradeRequest } from './trade-params'
import { fetchZeroExQuote, type ZeroExQuote } from './zerox'

/** What the trade sheet shows and the wallet signs. Token amounts are raw-unit decimal strings. */
export interface TradeQuoteView {
  readonly ticker: string
  readonly symbol: string
  readonly side: TradeRequest['side']
  readonly sellToken: Address
  readonly buyToken: Address
  readonly sellAmount: string
  readonly buyAmount: string
  readonly minBuyAmount: string
  /** Augrin's 0.25% in USDC raw units, and 0x's own fee in whichever token 0x takes it (USDC or the stock). */
  readonly fees: { readonly augrin: string; readonly zeroEx: { readonly amount: string; readonly token: string } | null }
  readonly poolPrice: number
  readonly executionPrice: number
  readonly priceImpact: number
  readonly maxImpact: number
  /** Present when the wallet must approve AllowanceHolder for the sell token first. */
  readonly approval: { readonly token: Address; readonly spender: Address; readonly amount: string } | null
  readonly balanceShort: boolean
  /** `skipped` until approval and balance are in place (the swap would revert for that reason alone). */
  readonly simulation: Simulation['status'] | 'skipped'
  readonly sources: readonly string[]
  readonly builderCode: string
  readonly tx: { readonly to: Address; readonly data: Hex; readonly value: '0'; readonly gas: string | null }
}

export type QuoteOutcome =
  | { readonly ok: true; readonly quote: TradeQuoteView }
  | { readonly ok: false; readonly status: 422 | 502; readonly error: string }

export interface QuoteInput {
  readonly rpcUrls: readonly string[]
  readonly apiKey: string
  readonly request: TradeRequest
  readonly fetcher?: Fetcher
}

const refuse = (status: 422 | 502, error: string): QuoteOutcome => ({ ok: false, status, error })

const pct = (x: number): string => `${(x * 100).toFixed(2)}%`

function viewOf(request: TradeRequest, quote: ZeroExQuote, prices: { pool: number; execution: number; impact: number }, simulation: TradeQuoteView['simulation']): TradeQuoteView {
  const { config, side, sellAmount } = request
  const sellToken = side === 'buy' ? USDC : config.token
  return {
    ticker: config.ticker,
    symbol: config.symbol,
    side,
    sellToken,
    buyToken: side === 'buy' ? config.token : USDC,
    sellAmount: sellAmount.toString(),
    buyAmount: quote.buyAmount.toString(),
    minBuyAmount: quote.minBuyAmount.toString(),
    fees: {
      augrin: quote.integratorFee?.amount.toString() ?? '0',
      zeroEx: quote.zeroExFee ? { amount: quote.zeroExFee.amount.toString(), token: quote.zeroExFee.token } : null,
    },
    poolPrice: prices.pool,
    executionPrice: prices.execution,
    priceImpact: prices.impact,
    maxImpact: TRADE_MAX_IMPACT,
    approval: quote.allowanceShort ? { token: sellToken, spender: ALLOWANCE_HOLDER, amount: sellAmount.toString() } : null,
    balanceShort: quote.balanceShort !== null,
    simulation,
    sources: quote.sources,
    builderCode: BUILDER_CODE,
    tx: { to: quote.transaction.to, data: withBuilderCode(quote.transaction.data), value: '0', gas: quote.transaction.gas?.toString() ?? null },
  }
}

/** Checks the wallet against the token's rules, quotes through 0x, enforces the price-impact limit and simulates. */
export async function quoteTrade({ rpcUrls, apiKey, request, fetcher }: QuoteInput): Promise<QuoteOutcome> {
  const { config, side, sellAmount, taker } = request
  const checks = await readMarketChecks(rpcUrls, config, side, taker)
  if (checks.refusal) return refuse(422, checks.refusal)
  if (checks.poolPrice === null) return refuse(502, `Couldn't read the ${config.symbol} pool price; try again`)
  const sizeError = side === 'sell' ? sellValueError(sellAmount, checks.poolPrice) : null
  if (sizeError) return refuse(422, sizeError)

  const [sellToken, buyToken] = side === 'buy' ? [USDC, config.token] : [config.token, USDC]
  const zx = await fetchZeroExQuote({ apiKey, sellToken, buyToken, sellAmount, taker, fetcher })
  if (!zx.ok) return refuse(zx.error.startsWith('No route') ? 422 : 502, zx.error)
  const fees = [zx.quote.integratorFee, zx.quote.zeroExFee].filter((f): f is FeeAmount => f !== null)
  const execution = executionPrice({ side, sellAmount, buyAmount: zx.quote.buyAmount, fees })
  if (execution === null) return refuse(502, '0x quote fills nothing')
  const impact = priceImpact(side, execution, checks.poolPrice)
  if (impact > TRADE_MAX_IMPACT) return refuse(422, `Price impact is ${pct(impact)}, above the ${pct(TRADE_MAX_IMPACT)} limit; try a smaller amount`)

  const ready = !zx.quote.allowanceShort && !zx.quote.balanceShort
  const data = withBuilderCode(zx.quote.transaction.data)
  const simulation = ready ? await simulateSwap(rpcUrls, { to: zx.quote.transaction.to, data }, taker) : null
  if (simulation?.status === 'reverted') return refuse(422, `This trade would fail onchain: ${simulation.reason}`)
  return { ok: true, quote: viewOf(request, zx.quote, { pool: checks.poolPrice, execution, impact }, simulation?.status ?? 'skipped') }
}
