import {
  ALLOWANCE_HOLDER, e18ToNumber, ethCall, POLICY_REGISTRY, POLICY_SCOPES, poolPriceE18, readBool, readUint, slipstreamPoolAbi,
  type TickerConfig,
} from '@augrin/chain'
import { encodeFunctionData, parseAbi, type Address, type Hex } from 'viem'
import { errorMessage } from '../rpc-first'
import { readMany, type Read } from '../calls/read-many'
import type { TradeSide } from './trade-params'

const policyAbi = parseAbi([
  'function policyId(bytes32 scope) view returns (uint64)',
  'function isAuthorized(uint64 policyId, address account) view returns (bool)',
])

type Scope = keyof typeof POLICY_SCOPES

/**
 * Who the stock token checks on this trade (B20 policies, checked on every transfer): a buy sends the stock to the
 * taker (receiver); a sell moves it from the taker (sender) through AllowanceHolder's transferFrom (executor).
 * The 0x settler and pools in between are not known before the quote; the simulation covers them.
 */
const CHECKS: Readonly<Record<TradeSide, readonly { readonly scope: Scope; readonly who: 'taker' | 'spender' }[]>> = {
  buy: [{ scope: 'receiver', who: 'taker' }],
  sell: [{ scope: 'sender', who: 'taker' }, { scope: 'executor', who: 'spender' }],
}

export interface MarketChecks {
  /** The pool's mid price (USDC per share) right now; null if slot0 couldn't be read. */
  readonly poolPrice: number | null
  /** Why the token would refuse this wallet; null when every policy check passed. */
  readonly refusal: string | null
}

function poolPriceOf(config: TickerConfig, slot0: Hex | null): number | null {
  if (!slot0) return null
  const sqrtPriceX96 = readUint(slot0, 0)
  if (sqrtPriceX96 <= 0n) return null
  return e18ToNumber(poolPriceE18({ sqrtPriceX96, decimals0: config.token0Decimals, decimals1: config.token1Decimals, baseIsToken0: config.stockIsToken0 }))
}

/** A successful call that returned less than one ABI word (e.g. not a B20 token) counts as a failure. */
const answered = (r: { readonly success: boolean; readonly returnData: Hex }): boolean => r.success && r.returnData.length >= 66

const policyIdRead = (token: Address, scope: Scope): Read => ({
  target: token,
  callData: encodeFunctionData({ abi: policyAbi, functionName: 'policyId', args: [POLICY_SCOPES[scope]] }),
})

const authorizedRead = (policyId: bigint, account: Address): Read => ({
  target: POLICY_REGISTRY,
  callData: encodeFunctionData({ abi: policyAbi, functionName: 'isAuthorized', args: [policyId, account] }),
})

/** Pool price + the token's policy checks for this wallet, in two multicalls. Unreadable policies refuse the trade. */
export async function readMarketChecks(rpcUrls: readonly string[], config: TickerConfig, side: TradeSide, taker: Address): Promise<MarketChecks> {
  const checks = CHECKS[side]
  const slot0Read: Read = { target: config.pool, callData: encodeFunctionData({ abi: slipstreamPoolAbi, functionName: 'slot0' }) }
  const [slot0, ...ids] = await readMany(rpcUrls, [slot0Read, ...checks.map((c) => policyIdRead(config.token, c.scope))])
  const poolPrice = poolPriceOf(config, slot0.success ? slot0.returnData : null)
  if (!ids.every(answered)) return { poolPrice, refusal: `Couldn't read ${config.symbol}'s transfer rules; try again` }
  const accounts = checks.map((c) => (c.who === 'taker' ? taker : ALLOWANCE_HOLDER))
  const answers = await readMany(rpcUrls, ids.map((r, i) => authorizedRead(readUint(r.returnData, 0), accounts[i])))
  const failed = checks.find((_, i) => !answered(answers[i]) || !readBool(answers[i].returnData, 0))
  if (!failed) return { poolPrice, refusal: null }
  const refusal = failed.who === 'taker'
    ? `${config.symbol}'s transfer rules don't allow this wallet to ${side === 'buy' ? 'receive' : 'send'} it`
    : `${config.symbol}'s transfer rules don't allow the 0x router to move it`
  return { poolPrice, refusal }
}

export type Simulation = { readonly status: 'ok' } | { readonly status: 'reverted'; readonly reason: string } | { readonly status: 'unknown' }

/** Short revert reason from an RPC error message (never the RPC URL: ethCall's errors don't carry it). */
const revertReason = (message: string): string => message.replace(/^RPC error -?\d+: /, '').replace(/\s+/g, ' ').slice(0, 160)

/** eth_call of the swap from the taker at "latest". A revert is final; other RPC failures try the next RPC. */
export async function simulateSwap(rpcUrls: readonly string[], tx: { readonly to: Address; readonly data: Hex }, taker: Address): Promise<Simulation> {
  for (const url of rpcUrls) {
    try {
      await ethCall({ url, to: tx.to, data: tx.data, from: taker })
      return { status: 'ok' }
    } catch (error) {
      const message = errorMessage(error)
      if (/revert/i.test(message)) return { status: 'reverted', reason: revertReason(message) }
    }
  }
  return { status: 'unknown' }
}
