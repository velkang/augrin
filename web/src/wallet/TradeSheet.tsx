import { useState } from 'react'
import { WagmiProvider, useConnection } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { quoteRows, validAmount } from '../lib/trade'
import { basescanTx } from '../lib/calls'
import type { TradeSide } from '../lib/types'
import { walletConfig } from './config'
import { ConnectWallet } from './ConnectWallet'
import { readDeclaration, writeDeclaration } from './declaration'
import { isLocked, useTrade, type TradeState } from './use-trade'

const queryClient = new QueryClient()

function QuoteDetails({ state }: { readonly state: Extract<TradeState, { kind: 'quoted' }> }) {
  const { quote } = state
  return (
    <>
      {state.refreshed && <p className="trade-note">The price moved, so this is a fresh quote. Check it and confirm again.</p>}
      <dl className="trade-rows">
        {quoteRows(quote).map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd className="num">{row.value}</dd>
          </div>
        ))}
      </dl>
      {quote.balanceShort && <p className="error" role="alert">This wallet doesn't hold enough {quote.side === 'buy' ? 'USDC' : quote.symbol} for this trade.</p>}
      {quote.approval && <p className="trade-note muted">Includes a one-time approval of exactly this amount for the 0x router.</p>}
    </>
  )
}

function TradeForm({ ticker, symbol }: { readonly ticker: string; readonly symbol: string }) {
  const { state, taker, quote, confirm, reset, startOver } = useTrade()
  const [side, setSide] = useState<TradeSide>('buy')
  const [amount, setAmount] = useState('')
  const amountError = validAmount(amount, side)
  const request = { ticker, side, amount }
  const busy = isLocked(state)
  const change = (next: () => void) => {
    if (busy && state.kind !== 'quoting') return
    next()
    reset()
  }

  return (
    <form className="trade-form" onSubmit={(e) => { e.preventDefault(); if (!amountError) void quote(request) }}>
      <div className="trade-sides" role="radiogroup" aria-label="Buy or sell">
        {(['buy', 'sell'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={side === s} className={`seg${side === s ? ' seg-on' : ''}`} disabled={busy && state.kind !== 'quoting'} onClick={() => change(() => setSide(s))}>
            {s === 'buy' ? 'Buy' : 'Sell'}
          </button>
        ))}
      </div>
      <label className="trade-amount">
        <span>{side === 'buy' ? 'Amount in USDC' : `Shares of ${symbol}`}</span>
        <input inputMode="decimal" autoComplete="off" readOnly={busy && state.kind !== 'quoting'} value={amount} placeholder={side === 'buy' ? '25' : '0.1'} onChange={(e) => change(() => setAmount(e.target.value))} />
      </label>
      {amount !== '' && amountError && <p className="trade-note muted">{amountError}</p>}
      <button type="submit" className="button" disabled={!taker || !!amountError || busy || state.kind === 'done'}>
        {state.kind === 'quoting' ? 'Getting a quote…' : 'Get quote'}
      </button>

      {state.kind === 'quoted' && <QuoteDetails state={state} />}
      {state.kind === 'quoted' && (
        <button type="button" className="button button-primary" disabled={state.quote.balanceShort} onClick={() => void confirm(state, request)}>
          {side === 'buy' ? `Buy ${symbol}` : `Sell ${symbol}`}
        </button>
      )}
      {state.kind === 'sending' && <p className="trade-note" aria-live="polite">Confirm in your wallet…</p>}
      {state.kind === 'pending' && (
        <div className="trade-note" aria-live="polite">
          <p>Sent. Waiting for Base to include it… If this takes more than a couple of minutes, check your wallet's activity before trading again.</p>
          <button type="button" className="link-button" onClick={startOver}>I've checked my wallet, start over</button>
        </div>
      )}
      {state.kind === 'done' && (
        <p className="trade-done" aria-live="polite">
          Done.{' '}
          {state.txHash && basescanTx(state.txHash) && (
            <a href={basescanTx(state.txHash) ?? undefined} target="_blank" rel="noreferrer">View on Basescan</a>
          )}{' '}
          <button type="button" className="link-button" onClick={startOver}>New trade</button>
        </p>
      )}
      {state.kind === 'error' && <p className="error" role="alert">{state.message}</p>}
    </form>
  )
}

function Gate({ ticker, symbol }: { readonly ticker: string; readonly symbol: string }) {
  const [declared, setDeclared] = useState(readDeclaration)
  const connection = useConnection()
  const toggle = (value: boolean) => {
    setDeclared(value)
    writeDeclaration(value)
  }
  return (
    <>
      <label className="trade-declare">
        <input type="checkbox" checked={declared} onChange={(e) => toggle(e.target.checked)} />
        <span>I am not a US person and I am not in the US. Coinbase stock tokens are not offered to US persons.</span>
      </label>
      {declared && <ConnectWallet />}
      {declared && connection.status === 'connected' && <TradeForm ticker={ticker} symbol={symbol} />}
    </>
  )
}

/** Loaded on demand from the ticker page, so the wallet libraries never weigh on the board. */
export default function TradeSheet({ ticker, symbol }: { readonly ticker: string; readonly symbol: string }) {
  return (
    <WagmiProvider config={walletConfig}>
      <QueryClientProvider client={queryClient}>
        <Gate ticker={ticker} symbol={symbol} />
        <p className="trade-fine muted">
          Swaps run through 0x on Base. Augrin adds a 0.25% fee and 0x adds its own; both are shown before you confirm. Information, not advice.
        </p>
      </QueryClientProvider>
    </WagmiProvider>
  )
}
