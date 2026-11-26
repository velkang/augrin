import { useCallback, useEffect, useRef, useState } from 'react'
import { useConnection, useSwitchChain } from 'wagmi'
import { base } from 'wagmi/chains'
import type { Address, Hex } from 'viem'
import { getJson } from '../lib/api'
import { isQuoteFresh, normalizeAmount, QUOTE_TTL_MS, quoteMismatch, quotePath, validAmount } from '../lib/trade'
import type { SendStep } from '../lib/trade-button'
import type { TradeQuote, TradeSide } from '../lib/types'
import { confirmTrade, submitTrade } from './send-trade'

/** Quote shortly after typing stops (Doherty threshold: the price appears without an extra tap). */
const QUOTE_DEBOUNCE_MS = 450

export interface TradeRequest {
  readonly ticker: string
  readonly side: TradeSide
  readonly amount: string
}

export type TradeState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'quoting' }
  | { readonly kind: 'quoted'; readonly quote: TradeQuote; readonly quotedAt: number; readonly taker: Address }
  | { readonly kind: 'sending'; readonly quote: TradeQuote; readonly step: SendStep }
  /** Handed to the wallet, not yet seen onchain: never offer a retry from here. */
  | { readonly kind: 'pending'; readonly quote: TradeQuote }
  | { readonly kind: 'done'; readonly quote: TradeQuote; readonly txHash: Hex | null }
  | { readonly kind: 'error'; readonly message: string }

/** A trade is out (or about to be): inputs are locked and nothing re-quotes. */
export const isLocked = (state: TradeState): boolean => state.kind === 'sending' || state.kind === 'pending'

function walletMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  if (/reject|denied|cancel/i.test(text)) return 'Cancelled in your wallet. The swap was not sent.'
  return `${text.split('\n')[0].slice(0, 200)} The swap was not sent.`
}

/** Live quote for what's typed → switch to Base → approve + swap → wait for Base. */
export function useTrade(request: TradeRequest) {
  const connection = useConnection()
  const { mutateAsync: switchChain } = useSwitchChain()
  const [state, setState] = useState<TradeState>({ kind: 'idle' })
  const requestId = useRef(0)
  const locked = useRef(false)
  const taker = connection.address as Address | undefined
  const { ticker, side } = request
  const amount = normalizeAmount(request.amount)
  locked.current = isLocked(state) || state.kind === 'done'

  const fetchQuote = useCallback(async () => {
    if (!taker || validAmount(amount, side)) return
    const id = ++requestId.current
    setState({ kind: 'quoting' })
    try {
      const quote = await getJson<TradeQuote>(quotePath({ ticker, side, amount, taker }))
      if (id !== requestId.current) return
      const mismatch = quoteMismatch(quote, { ticker, side, amount })
      setState(mismatch ? { kind: 'error', message: mismatch } : { kind: 'quoted', quote, quotedAt: Date.now(), taker })
    } catch (error) {
      if (id === requestId.current) setState({ kind: 'error', message: error instanceof Error ? error.message : 'Quote failed' })
    }
  }, [taker, ticker, side, amount])

  // Re-quote whenever the trade or the wallet changes (a quote belongs to the wallet that asked for it).
  useEffect(() => {
    if (locked.current) return
    requestId.current += 1
    if (!taker || validAmount(amount, side)) return setState({ kind: 'idle' })
    setState({ kind: 'quoting' })
    const timer = setTimeout(() => void fetchQuote(), QUOTE_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [fetchQuote, taker, amount, side])

  // Keep a shown quote fresh: prices move, and an old quote is refused at confirm anyway.
  useEffect(() => {
    if (state.kind !== 'quoted') return
    const timer = setTimeout(() => void fetchQuote(), Math.max(0, state.quotedAt + QUOTE_TTL_MS - Date.now()))
    return () => clearTimeout(timer)
  }, [state, fetchQuote])

  const confirm = useCallback(async () => {
    if (state.kind !== 'quoted') return
    if (state.taker !== taker || !isQuoteFresh(state.quotedAt, Date.now())) return fetchQuote()
    requestId.current += 1
    const quote = state.quote
    setState({ kind: 'sending', quote, step: 'confirm' })
    let submitted
    try {
      if (connection.chainId !== base.id) await switchChain({ chainId: base.id })
      submitted = await submitTrade(quote, connection.connector?.id, (step) => setState({ kind: 'sending', quote, step }))
    } catch (error) {
      // submitTrade throws only before the swap reaches the wallet (an approval may already be onchain).
      return setState({ kind: 'error', message: walletMessage(error) })
    }
    setState({ kind: 'pending', quote })
    const result = await confirmTrade(submitted)
    if (result.status === 'success') return setState({ kind: 'done', quote, txHash: result.hash })
    if (result.status === 'reverted') return setState({ kind: 'error', message: 'The trade reverted onchain, so nothing was swapped. Check your wallet.' })
    // Still unconfirmed after the wait: stay on "pending" until the user has checked their wallet.
  }, [state, taker, connection.chainId, connection.connector?.id, fetchQuote, switchChain])

  /** After "done", or after "pending" once the user has checked their wallet. */
  const startOver = useCallback(() => {
    requestId.current += 1
    locked.current = false
    setState({ kind: 'idle' })
  }, [])

  return { state, taker, connected: connection.status === 'connected', confirm, startOver, retry: fetchQuote }
}
