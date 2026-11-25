import { STOCK_DECIMALS, USDC_DECIMALS, type TickerConfig } from '@augrin/chain'
import type { Address } from 'viem'
import { TRADE_MAX_USDC, TRADE_MIN_USDC } from '../config'
import { TICKER_BY_NAME } from '../tickers'

export type TradeSide = 'buy' | 'sell'

/** A validated quote request. Buys spend USDC; sells spend the stock token. */
export interface TradeRequest {
  readonly config: TickerConfig
  readonly side: TradeSide
  /** Amount of the token sold, in its raw units (USDC 6 dp, stock 8 dp). */
  readonly sellAmount: bigint
  readonly taker: Address
}

export type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }

const fail = (error: string): Parsed<never> => ({ ok: false, error })

/** Decimal string → raw units; null when it isn't a plain positive decimal. */
function toUnits(text: string, decimals: number): bigint | 'too-precise' | null {
  const match = /^(\d{1,9})(?:\.(\d+))?$/.exec(text)
  if (!match) return null
  const [, whole, fraction = ''] = match
  if (fraction.length > decimals) return 'too-precise'
  const units = BigInt(whole + fraction.padEnd(decimals, '0'))
  return units > 0n ? units : null
}

/** 0x requires taker > 0xffff; anything else must be a 20-byte hex address. */
function isTaker(value: string | undefined): value is Address {
  return !!value && /^0x[0-9a-fA-F]{40}$/.test(value) && BigInt(value) > 0xffffn
}

function usdcLimitError(units: bigint): string | null {
  const scale = 10n ** BigInt(USDC_DECIMALS)
  if (units < BigInt(TRADE_MIN_USDC) * scale) return `Trades start at ${TRADE_MIN_USDC} USDC`
  if (units > BigInt(TRADE_MAX_USDC) * scale) return `Trades are limited to ${TRADE_MAX_USDC} USDC for now`
  return null
}

/** Validates `GET /api/trade/quote` query parameters. A sell's USDC limit is checked later, at the pool price. */
export function parseTradeQuery(query: Readonly<Record<string, string | undefined>>): Parsed<TradeRequest> {
  const config = TICKER_BY_NAME.get((query.ticker ?? '').toUpperCase())
  if (!config) return fail('Unknown ticker')
  const side = query.side
  if (side !== 'buy' && side !== 'sell') return fail('side must be buy or sell')
  const decimals = side === 'buy' ? USDC_DECIMALS : STOCK_DECIMALS
  const units = toUnits(query.amount ?? '', decimals)
  if (units === null) return fail('amount must be a positive number')
  if (units === 'too-precise') return fail(`amount has too many decimals (${side === 'buy' ? 'USDC' : config.symbol} has ${decimals})`)
  const limit = side === 'buy' ? usdcLimitError(units) : null
  if (limit) return fail(limit)
  if (!isTaker(query.taker)) return fail('taker must be a wallet address')
  if (query.declared !== '1') return fail('Confirm that you are not a US person')
  return { ok: true, value: { config, side, sellAmount: units, taker: query.taker } }
}

/** A sell's value at the pool price, checked against the same USDC limits as a buy. */
export function sellValueError(sellAmount: bigint, poolPrice: number): string | null {
  const usdc = (Number(sellAmount) / 10 ** STOCK_DECIMALS) * poolPrice
  return usdcLimitError(BigInt(Math.round(usdc * 10 ** USDC_DECIMALS)))
}
