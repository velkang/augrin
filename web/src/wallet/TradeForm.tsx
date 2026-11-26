import { useState } from 'react'
import { useAppKit } from '@reown/appkit/react'
import { TICKERS } from '@augrin/chain'
import { formatUnits, quickAmounts, validAmount } from '../lib/trade'
import { primaryButton } from '../lib/trade-button'
import type { TradeSide } from '../lib/types'
import { QuoteSummary } from './QuoteSummary'
import { TradeDone, TradePending } from './TradeResult'
import { useBalances } from './use-balances'
import { isLocked, useTrade } from './use-trade'

interface Props {
  readonly ticker: string
  readonly symbol: string
  /** Side to start on (the terminal's B and S keys). */
  readonly initialSide?: TradeSide
}

export function TradeForm({ ticker, symbol, initialSide = 'buy' }: Props) {
  const [side, setSide] = useState<TradeSide>(initialSide)
  const [amount, setAmount] = useState('')
  const { state, taker, connected, confirm, startOver, retry } = useTrade({ ticker, side, amount })
  const stockToken = TICKERS.find((t) => t.ticker === ticker)?.token ?? null
  const { balances, refetch } = useBalances(taker, stockToken)
  const locked = isLocked(state)
  const balance = side === 'buy' ? balances.usdc : balances.stock
  const amountError = amount.trim() === '' ? null : validAmount(amount, side)
  const quote = state.kind === 'quoted' || state.kind === 'sending' || state.kind === 'pending' ? state.quote : null
  const button = primaryButton({
    connected, side, symbol, amount, amountError, flow: state.kind,
    step: state.kind === 'sending' ? state.step : null, balanceShort: quote?.balanceShort ?? false,
  })
  const { open } = useAppKit()

  if (state.kind === 'done') {
    const finish = () => {
      setAmount('')
      startOver()
      void refetch()
    }
    return <TradeDone quote={state.quote} txHash={state.txHash} onNew={finish} />
  }

  const onPrimary = () => {
    if (button.action === 'connect') void open({ view: 'Connect' })
    if (button.action === 'trade') void confirm()
  }

  return (
    <form className="trade-form" onSubmit={(e) => { e.preventDefault(); onPrimary() }}>
      <div className="trade-sides" role="radiogroup" aria-label="Buy or sell">
        {(['buy', 'sell'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={side === s} disabled={locked} className={`seg${side === s ? ' seg-on' : ''}`} onClick={() => setSide(s)}>
            {s === 'buy' ? 'Buy' : 'Sell'}
          </button>
        ))}
      </div>

      <label className="trade-amount">
        <span className="trade-amount-head">
          <span>{side === 'buy' ? 'Pay with USDC' : `Sell ${symbol}`}</span>
          {balance !== null && (
            <span className="muted num">Balance {side === 'buy' ? formatUnits(balance.toString(), 6, 2) : formatUnits(balance.toString(), 8, 6)}</span>
          )}
        </span>
        <span className="trade-input">
          <input inputMode="decimal" autoComplete="off" enterKeyHint="done" readOnly={locked} value={amount} placeholder="0" aria-invalid={!!amountError} onChange={(e) => setAmount(e.target.value)} />
          <span className="trade-unit muted">{side === 'buy' ? 'USDC' : symbol}</span>
        </span>
      </label>

      {connected && !locked && (
        <div className="chips" role="group" aria-label="Quick amounts">
          {quickAmounts(side, balance).map((q) => (
            <button key={q.label} type="button" className="chip" onClick={() => setAmount(q.amount)}>
              {q.label}
            </button>
          ))}
        </div>
      )}

      <QuoteSummary quote={quote} loading={state.kind === 'quoting'} />
      {state.kind === 'error' && (
        <p className="error" role="alert">
          {state.message}{' '}
          <button type="button" className="link-button" onClick={() => void retry()}>Try again</button>
        </p>
      )}
      {state.kind === 'pending' && <TradePending onCheck={() => { setAmount(''); startOver() }} />}

      <button type="submit" className="button button-primary button-wide" disabled={button.action === 'none'}>
        {button.label}
      </button>
    </form>
  )
}
