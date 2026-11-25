import { ALLOWANCE_HOLDER, AUGRIN_FEE_RECIPIENT, BASE_CHAIN_ID, SWAP_FEE_BPS, SWAP_SLIPPAGE_BPS, USDC, type Fetcher } from '@augrin/chain'
import { decodeFunctionData, parseAbi, type Address, type Hex } from 'viem'
import { ZEROX_BASE_URL, ZEROX_TIMEOUT_MS } from '../config'
import type { FeeAmount } from './trade-math'

export interface ZeroExRequest {
  /** 0x key (Worker secret ZEROX_API_KEY). Never put in errors or logs. */
  readonly apiKey: string
  readonly sellToken: Address
  readonly buyToken: Address
  readonly sellAmount: bigint
  readonly taker: Address
  readonly fetcher?: Fetcher
}

export interface ZeroExQuote {
  readonly buyAmount: bigint
  readonly minBuyAmount: bigint
  readonly integratorFee: FeeAmount | null
  readonly zeroExFee: FeeAmount | null
  /** Set when the taker still has to approve AllowanceHolder for the sell token. */
  readonly allowanceShort: { readonly actual: bigint } | null
  /** Set when the taker holds less of the sell token than the trade needs. */
  readonly balanceShort: { readonly actual: bigint } | null
  readonly sources: readonly string[]
  readonly transaction: { readonly to: Address; readonly data: Hex; readonly gas: bigint | null }
}

export type ZeroExResult = { readonly ok: true; readonly quote: ZeroExQuote } | { readonly ok: false; readonly error: string }

type Json = Record<string, unknown>

/** AllowanceHolder's entry point: pulls `amount` of `token` from the taker for `operator`, then calls `target`. */
const allowanceHolderAbi = parseAbi(['function exec(address operator, address token, uint256 amount, address target, bytes data) payable returns (bytes)'])

const obj = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null)
const uint = (v: unknown): bigint | null => (typeof v === 'string' && /^\d{1,78}$/.test(v) ? BigInt(v) : null)
const sameAddress = (a: unknown, b: string): boolean => typeof a === 'string' && a.toLowerCase() === b.toLowerCase()

function quoteUrl(r: ZeroExRequest): string {
  const params = new URLSearchParams({
    chainId: String(BASE_CHAIN_ID),
    sellToken: r.sellToken,
    buyToken: r.buyToken,
    sellAmount: r.sellAmount.toString(),
    taker: r.taker,
    swapFeeBps: String(SWAP_FEE_BPS),
    swapFeeRecipient: AUGRIN_FEE_RECIPIENT,
    swapFeeToken: USDC,
    slippageBps: String(SWAP_SLIPPAGE_BPS),
  })
  return `${ZEROX_BASE_URL}/swap/allowance-holder/quote?${params}`
}

function feeOf(v: unknown): FeeAmount | null {
  const fee = obj(v)
  const amount = uint(fee?.amount)
  return fee && amount !== null && typeof fee.token === 'string' ? { amount, token: fee.token } : null
}

/** The calldata itself, not 0x's summary of it, must pull exactly the sell token and amount, for the settler it calls. */
function calldataError(data: Hex, r: ZeroExRequest): string | null {
  try {
    const { functionName, args } = decodeFunctionData({ abi: allowanceHolderAbi, data })
    if (functionName !== 'exec') return '0x quote calls an unexpected function'
    const [operator, token, amount, target] = args
    if (!sameAddress(token, r.sellToken) || amount !== r.sellAmount) return '0x quote moves a different token or amount'
    return sameAddress(operator, target) ? null : '0x quote has an unexpected operator'
  } catch {
    return '0x quote calls an unexpected function'
  }
}

/** minBuyAmount must sit within our slippage of buyAmount (0x reports both; the calldata enforces the minimum). */
function minimumError(buyAmount: bigint, minBuyAmount: bigint): string | null {
  const floor = (buyAmount * BigInt(10_000 - SWAP_SLIPPAGE_BPS)) / 10_000n
  return minBuyAmount >= floor && minBuyAmount <= buyAmount && minBuyAmount > 0n ? null : '0x quote allows more slippage than 1%'
}

function shortOf(v: unknown): { readonly actual: bigint } | null {
  const actual = uint(obj(v)?.actual)
  return actual === null ? null : { actual }
}

function sourcesOf(route: unknown): readonly string[] {
  const fills = obj(route)?.fills
  if (!Array.isArray(fills)) return []
  return [...new Set(fills.map((f) => obj(f)?.source).filter((s): s is string => typeof s === 'string'))]
}

/** Checks the parts we sign: AllowanceHolder as `to`, no ETH, the exact sell amount, our fee in USDC. */
function parseQuote(body: Json, r: ZeroExRequest): ZeroExResult {
  if (body.liquidityAvailable !== true) return { ok: false, error: 'No route for this trade right now' }
  const tx = obj(body.transaction)
  const buyAmount = uint(body.buyAmount)
  const minBuyAmount = uint(body.minBuyAmount)
  const data = tx?.data
  if (!tx || buyAmount === null || minBuyAmount === null || typeof data !== 'string' || !/^0x[0-9a-fA-F]+$/.test(data)) {
    return { ok: false, error: '0x quote is missing fields' }
  }
  if (!sameAddress(tx.to, ALLOWANCE_HOLDER)) return { ok: false, error: '0x quote targets an unexpected contract' }
  if (uint(tx.value) !== 0n) return { ok: false, error: '0x quote asks for ETH' }
  if (uint(body.sellAmount) !== r.sellAmount) return { ok: false, error: '0x quote sells a different amount' }
  if (!sameAddress(body.sellToken, r.sellToken) || !sameAddress(body.buyToken, r.buyToken)) return { ok: false, error: '0x quote trades different tokens' }
  const bound = calldataError(data as Hex, r) ?? minimumError(buyAmount, minBuyAmount)
  if (bound) return { ok: false, error: bound }
  const fees = obj(body.fees)
  const integratorFee = feeOf(fees?.integratorFee)
  if (!integratorFee || !sameAddress(integratorFee.token, USDC)) return { ok: false, error: '0x quote is missing the Augrin fee' }
  const issues = obj(body.issues)
  const allowance = obj(issues?.allowance)
  if (allowance && !sameAddress(allowance.spender, ALLOWANCE_HOLDER)) return { ok: false, error: '0x quote asks to approve an unexpected spender' }
  return {
    ok: true,
    quote: {
      buyAmount,
      minBuyAmount,
      integratorFee,
      zeroExFee: feeOf(fees?.zeroExFee),
      allowanceShort: shortOf(allowance),
      balanceShort: shortOf(issues?.balance),
      sources: sourcesOf(body.route),
      transaction: { to: ALLOWANCE_HOLDER, data: data as Hex, gas: uint(tx.gas) },
    },
  }
}

/** 0x's error body has `name` and `message`; keep it short and never echo the request (it carries the key header only). */
function errorOf(status: number, body: Json | null): string {
  const message = typeof body?.message === 'string' ? body.message.slice(0, 160) : null
  const name = typeof body?.name === 'string' ? body.name.slice(0, 60) : null
  return `0x quote failed (${status}${name ? ` ${name}` : ''})${message ? `: ${message}` : ''}`
}

/** One 0x allowance-holder quote with Augrin's 0.25% fee in USDC. */
export async function fetchZeroExQuote(r: ZeroExRequest): Promise<ZeroExResult> {
  const fetcher = r.fetcher ?? fetch
  let res: Response
  try {
    res = await fetcher(quoteUrl(r), {
      method: 'GET',
      headers: { '0x-api-key': r.apiKey, '0x-version': 'v2', accept: 'application/json' },
      signal: AbortSignal.timeout(ZEROX_TIMEOUT_MS),
    })
  } catch {
    return { ok: false, error: '0x did not answer' }
  }
  const body = obj(await res.json().catch(() => null))
  if (!res.ok || !body) return { ok: false, error: errorOf(res.status, body) }
  return parseQuote(body, r)
}
