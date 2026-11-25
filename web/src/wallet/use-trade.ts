import { useCallback, useEffect, useRef, useState } from 'react'
import { useConnection, useSwitchChain } from 'wagmi'
import { base } from 'wagmi/chains'
import type { Address, Hex } from 'viem'
import { getJson } from '../lib/api'
import { isQuoteFresh, quoteMismatch, quotePath } from '../lib/trade'
import type { TradeQuote, TradeSide } from '../lib/types'
import { confirmTrade, submitTrade } from './send-trade'

export interface TradeRequest {
  readonly ticker: string
  readonly side: TradeSide
  readonly amount: string
}

export type TradeState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'quoting' }
  | { readonly kind: 'quoted'; readonly quote: TradeQuote; readonly quotedAt: number; readonly taker: Address; readonly refreshed: boolean }
  | { readonly kind: 'sending'; readonly quote: TradeQuote }
  /** Handed to the wallet, not yet seen onchain: never offer a retry from here. */
  | { readonly kind: 'pending'; readonly quote: TradeQuote }
  | { readonly kind: 'done'; readonly quote: TradeQuote; readonly txHash: Hex | null }
  | { readonly kind: 'error'; readonly message: string }

/** States in which the form is locked: a quote is loading or a trade is out. */
export const isLocked = (state: TradeState): boolean => state.kind === 'quoting' || state.kind === 'sending' || state.kind === 'pending'

/** Wallet errors are long (stack-like); keep the first line, and say plainly when the user cancelled. */
function walletMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  if (/reject|denied|cancel/i.test(text)) return 'Cancelled in the wallet. The swap was not sent.'
  return `${text.split('\n')[0].slice(0, 200)} The swap was not sent.`
}

/** Quote → (re-quote if stale) → switch to Base → approve + swap → wait for Base. */
export function useTrade() {
  const connection = useConnection()
  const { mutateAsync: switchChain } = useSwitchChain()
  const [state, setState] = useState<TradeState>({ kind: 'idle' })
  const requestId = useRef(0)
  const taker = connection.address as Address | undefined

  const reset = useCallback(() => {
    requestId.current += 1
    setState((s) => (isLocked(s) && s.kind !== 'quoting' ? s : { kind: 'idle' }))
  }, [])

  // A quote belongs to the wallet that asked for it: switching accounts drops it.
  useEffect(reset, [taker, reset])

  const fetchQuote = useCallback(async (request: TradeRequest, refreshed: boolean) => {
    if (!taker) return setState({ kind: 'error', message: 'Connect a wallet first' })
    const id = ++requestId.current
    setState({ kind: 'quoting' })
    try {
      const quote = await getJson<TradeQuote>(quotePath({ ...request, taker }))
      if (id !== requestId.current) return
      const mismatch = quoteMismatch(quote, request)
      setState(mismatch ? { kind: 'error', message: mismatch } : { kind: 'quoted', quote, quotedAt: Date.now(), taker, refreshed })
    } catch (error) {
      if (id === requestId.current) setState({ kind: 'error', message: error instanceof Error ? error.message : 'Quote failed' })
    }
  }, [taker])

  const quote = useCallback((request: TradeRequest) => fetchQuote(request, false), [fetchQuote])

  const confirm = useCallback(async (current: Extract<TradeState, { kind: 'quoted' }>, request: TradeRequest) => {
    if (current.taker !== taker || quoteMismatch(current.quote, request)) return fetchQuote(request, true)
    if (!isQuoteFresh(current.quotedAt, Date.now())) return fetchQuote(request, true)
    requestId.current += 1
    setState({ kind: 'sending', quote: current.quote })
    let submitted
    try {
      if (connection.chainId !== base.id) await switchChain({ chainId: base.id })
      submitted = await submitTrade(current.quote)
    } catch (error) {
      // submitTrade throws only before the swap is handed to the wallet (an approval may already be onchain).
      return setState({ kind: 'error', message: walletMessage(error) })
    }
    setState({ kind: 'pending', quote: current.quote })
    const result = await confirmTrade(submitted)
    if (result.status === 'success') return setState({ kind: 'done', quote: current.quote, txHash: result.hash })
    if (result.status === 'reverted') return setState({ kind: 'error', message: 'The trade reverted onchain, so nothing was swapped. Check your wallet.' })
    // Still pending after the wait: stay locked on "pending"; the user checks their wallet.
  }, [taker, connection.chainId, fetchQuote, switchChain])

  /** After "pending", only once the user has checked their wallet. */
  const startOver = useCallback(() => {
    requestId.current += 1
    setState({ kind: 'idle' })
  }, [])

  return { state, taker, quote, confirm, reset, startOver }
}
