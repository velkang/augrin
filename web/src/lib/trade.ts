/** Trade sheet logic (spec §8): amounts, the quote request, the rows shown, and the calls the wallet signs. */
import { encodeFunctionData, erc20Abi, type Address, type Hex } from 'viem'
import type { TradeQuote, TradeSide } from './types'

/** Pinned here too, so a wrong server answer can't point the wallet elsewhere. */
export const USDC: Address = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
export const ALLOWANCE_HOLDER: Address = '0x0000000000001fF3684f28c67538d4D072C22734'
/** Headroom on 0x's gas estimate for wallets that send approve and swap one by one. */
const GAS_HEADROOM_PCT = 130n

const USDC_DECIMALS = 6
const STOCK_DECIMALS = 8
/** 0x quotes move with the pool; one older than this is fetched again before signing. */
export const QUOTE_TTL_MS = 30_000

export const decimalsOf = (side: TradeSide): number => (side === 'buy' ? USDC_DECIMALS : STOCK_DECIMALS)

/** null when the typed amount can be quoted; otherwise what to fix. The API enforces the USDC limits. */
export function validAmount(text: string, side: TradeSide): string | null {
  const trimmed = text.trim()
  if (trimmed === '') return 'Enter an amount'
  const match = /^(\d{1,9})(?:\.(\d+))?$/.exec(trimmed)
  if (!match) return 'Enter a number like 25 or 0.5'
  if ((match[2] ?? '').length > decimalsOf(side)) return side === 'buy' ? 'USDC has 6 decimals' : 'Stock tokens have 8 decimals'
  return Number(trimmed) > 0 ? null : 'Enter an amount above zero'
}

export interface QuoteParams {
  readonly ticker: string
  readonly side: TradeSide
  readonly amount: string
  readonly taker: Address
}

/** `declared=1`: the user ticked "I am not a US person" (the API also blocks US visitors by country). */
export const quotePath = ({ ticker, side, amount, taker }: QuoteParams): string =>
  `/api/trade/quote?${new URLSearchParams({ ticker, side, amount: amount.trim(), taker, declared: '1' })}`

/** Raw token units → grouped decimal string with `places` decimals. */
export function formatUnits(raw: string, decimals: number, places: number): string {
  const value = Number(BigInt(raw)) / 10 ** decimals
  return value.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places })
}

/** Typed amount → raw units string (call only after validAmount passed). */
export function toUnits(text: string, side: TradeSide): string {
  const [whole, fraction = ''] = text.trim().split('.')
  return BigInt(whole + fraction.padEnd(decimalsOf(side), '0')).toString()
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

/** Defence in depth: the quote must be the trade the user typed, routed through AllowanceHolder, approving only it. */
export function quoteMismatch(q: TradeQuote, request: { readonly ticker: string; readonly side: TradeSide; readonly amount: string }): string | null {
  const usdcSide = request.side === 'buy' ? q.sellToken : q.buyToken
  if (q.ticker !== request.ticker || q.side !== request.side || q.sellAmount !== toUnits(request.amount, request.side) || !same(usdcSide, USDC)) {
    return "This quote doesn't match your trade. Get a new quote."
  }
  if (!same(q.tx.to, ALLOWANCE_HOLDER) || (q.approval && (!same(q.approval.spender, ALLOWANCE_HOLDER) || !same(q.approval.token, q.sellToken) || q.approval.amount !== q.sellAmount))) {
    return 'This quote points at an unexpected contract. Nothing was sent.'
  }
  return null
}

const usdc = (raw: string): string => `${formatUnits(raw, USDC_DECIMALS, 2)} USDC`
const shares = (raw: string, symbol: string): string => `${formatUnits(raw, STOCK_DECIMALS, 6)} ${symbol}`
const dollars = (n: number): string => `$${n.toFixed(2)}`

export interface QuoteRow {
  readonly label: string
  readonly value: string
}

/** Everything the user agrees to, in plain words. */
export function quoteRows(q: TradeQuote): readonly QuoteRow[] {
  const buy = q.side === 'buy'
  const out = (raw: string) => (buy ? shares(raw, q.symbol) : usdc(raw))
  const zeroEx = q.fees.zeroEx && (same(q.fees.zeroEx.token, USDC) ? usdc(q.fees.zeroEx.amount) : shares(q.fees.zeroEx.amount, q.symbol))
  const fees = `${usdc(q.fees.augrin)} Augrin (0.25%)${zeroEx ? ` + ${zeroEx} 0x` : ''}`
  return [
    { label: buy ? 'You pay' : 'You sell', value: buy ? usdc(q.sellAmount) : shares(q.sellAmount, q.symbol) },
    { label: 'You get (estimate)', value: out(q.buyAmount) },
    { label: 'At least', value: out(q.minBuyAmount) },
    { label: 'Price per share', value: `${dollars(q.executionPrice)} (pool ${dollars(q.poolPrice)})` },
    { label: 'Price impact', value: `${(q.priceImpact * 100).toFixed(2)}% (limit ${Math.round(q.maxImpact * 100)}%)` },
    { label: 'Fees', value: fees },
    { label: 'Route', value: `${q.sources.join(', ') || 'Unknown'} via 0x` },
  ]
}

export interface WalletCall {
  readonly to: Address
  readonly data: Hex
  readonly value?: bigint
}

/** Gas for the swap when it is sent on its own after the approval (wallets estimate against a state without it). */
export const swapGas = (q: TradeQuote): bigint | undefined => (q.tx.gas ? (BigInt(q.tx.gas) * GAS_HEADROOM_PCT) / 100n : undefined)

/** Approve exactly the amount sold (never unlimited), then the 0x swap with Augrin's Builder Code already appended. */
export function swapCalls(q: TradeQuote): readonly WalletCall[] {
  const swap: WalletCall = { to: q.tx.to, data: q.tx.data, value: 0n }
  if (!q.approval) return [swap]
  const approve: WalletCall = {
    to: q.approval.token,
    data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [q.approval.spender, BigInt(q.approval.amount)] }),
  }
  return [approve, swap]
}

export const isQuoteFresh = (quotedAtMs: number, nowMs: number): boolean => nowMs - quotedAtMs <= QUOTE_TTL_MS
