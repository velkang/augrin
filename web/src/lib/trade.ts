/** Trade sheet logic (spec §8): amounts, the quote request, the rows shown, and the calls the wallet signs. */
import { encodeFunctionData, erc20Abi, type Address, type Hex } from 'viem'
import type { TradeQuote, TradeSide } from './types'

/** Pinned here too, so a wrong server answer can't point the wallet elsewhere. */
export const USDC: Address = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
export const ALLOWANCE_HOLDER: Address = '0x0000000000001fF3684f28c67538d4D072C22734'
/** Augrin's Builder Code as an ERC-8021 data suffix (same as @augrin/chain BUILDER_CODE_SUFFIX; a test checks). */
export const BUILDER_CODE_SUFFIX: Hex = '0x62635f38646561396379760b0080218021802180218021802180218021'
/** Headroom on 0x's gas estimate for wallets that send approve and swap one by one. */
const GAS_HEADROOM_PCT = 130n

const USDC_DECIMALS = 6
const STOCK_DECIMALS = 8
/** 0x quotes move with the pool; one older than this is fetched again before signing. */
export const QUOTE_TTL_MS = 30_000

export const decimalsOf = (side: TradeSide): number => (side === 'buy' ? USDC_DECIMALS : STOCK_DECIMALS)

/**
 * Postel's law: accept "$1,250", "25 usdc" or " 0.5 " and keep only the number. Commas go only when they group
 * thousands; "1,5" stays as typed and is rejected, never read as 15.
 */
export function normalizeAmount(text: string): string {
  const bare = text.replace(/[$\s]/g, '').replace(/(usdc|usd)$/i, '')
  return /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(bare) ? bare.replace(/,/g, '') : bare
}

/** Raw units → shortest exact decimal text, e.g. 150000000n at 8 dp → "1.5". */
export function unitsToText(units: bigint, decimals: number): string {
  const text = units.toString().padStart(decimals + 1, '0')
  const whole = text.slice(0, -decimals)
  const fraction = text.slice(-decimals).replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : whole
}

export interface QuickAmount {
  readonly label: string
  readonly amount: string
}

/** A few sensible amounts as big tap targets (Hick's and Fitts's laws). Buys in USDC; sells as shares of the balance. */
export function quickAmounts(side: TradeSide, balance: bigint | null): readonly QuickAmount[] {
  if (side === 'buy') {
    const fixed = [10, 50, 100].map((n) => ({ label: `$${n}`, amount: String(n) }))
    return balance && balance > 0n ? [...fixed, { label: 'Max', amount: unitsToText(balance, USDC_DECIMALS) }] : fixed
  }
  if (!balance || balance <= 0n) return []
  return [
    { label: '25%', amount: unitsToText(balance / 4n, STOCK_DECIMALS) },
    { label: '50%', amount: unitsToText(balance / 2n, STOCK_DECIMALS) },
    { label: 'Max', amount: unitsToText(balance, STOCK_DECIMALS) },
  ]
}

/** null when the typed amount can be quoted; otherwise what to fix. The API enforces the USDC limits. */
export function validAmount(text: string, side: TradeSide): string | null {
  const trimmed = normalizeAmount(text)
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

/** `declared=1`: the user said in onboarding they're not a US person (the API also blocks US visitors by country). */
export const quotePath = ({ ticker, side, amount, taker }: QuoteParams): string =>
  `/api/trade/quote?${new URLSearchParams({ ticker, side, amount: normalizeAmount(amount), taker, declared: '1' })}`

/** Raw token units → grouped decimal string with `places` decimals. */
export function formatUnits(raw: string, decimals: number, places: number): string {
  const value = Number(BigInt(raw)) / 10 ** decimals
  return value.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places })
}

/** Typed amount → raw units string (call only after validAmount passed). */
export function toUnits(text: string, side: TradeSide): string {
  const [whole, fraction = ''] = normalizeAmount(text).split('.')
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

/** Our gas limit for the swap sent on its own: 0x's estimate + 30% (wallet estimates for this swap ran too tight). */
export const swapGas = (q: TradeQuote): bigint | undefined => (q.tx.gas ? (BigInt(q.tx.gas) * GAS_HEADROOM_PCT) / 100n : undefined)

/** Only Base Account gets approve + swap as one batch; every other wallet gets plain transactions with our gas limit. */
export const batchWith = (connectorId: string | undefined): boolean => connectorId === 'baseAccount'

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
