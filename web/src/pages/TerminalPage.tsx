import { useEffect, useMemo, useRef, useState } from 'react'
import { SidePanel } from '../components/terminal/SidePanel'
import { StatusStrip } from '../components/terminal/StatusStrip'
import { StockTable } from '../components/terminal/StockTable'
import type { TradeRequest } from '../components/TradeCard'
import { navigate } from '../hooks/use-route'
import { useNow } from '../hooks/use-now'
import { usePolling } from '../hooks/use-polling'
import { oneToWatch } from '../lib/brief'
import { tickerHref } from '../lib/route'
import { FILTERS, filterRows, moveSelection, shortcutOf, type Filter } from '../lib/terminal'
import type { Board } from '../lib/types'

const REFRESH_MS = 30_000

/** True when a key press should go to a field (or an open dialog), not to the terminal. */
function isTyping(event: KeyboardEvent): boolean {
  const target = event.composedPath()[0]
  if (document.querySelector('dialog[open]')) return true
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}

/** Every stock at once, for people who want the numbers: filters, find, keyboard, and an order ticket beside the table. */
export function TerminalPage() {
  const { data, error } = usePolling<Board>('/api/board', REFRESH_MS)
  const nowMs = useNow(30_000)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string | null>(null)
  const [request, setRequest] = useState<(TradeRequest & { readonly ticker: string }) | null>(null)
  const findRef = useRef<HTMLInputElement>(null)

  const visible = useMemo(() => (data ? filterRows(data.rows, filter, query) : []), [data, filter, query])
  const tickers = useMemo(() => visible.map((r) => r.ticker), [visible])
  const selected = chosen && tickers.includes(chosen) ? chosen : (data && oneToWatch(visible)?.ticker) ?? tickers[0] ?? null
  const row = data?.rows.find((r) => r.ticker === selected) ?? null

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = shortcutOf({ key: event.key, typing: isTyping(event), modified: event.metaKey || event.ctrlKey || event.altKey })
      if (!action) return
      event.preventDefault()
      if (action === 'find') findRef.current?.focus()
      if (action === 'clear') {
        setQuery('')
        findRef.current?.blur()
      }
      if (action === 'up' || action === 'down') {
        const next = moveSelection(tickers, selected, action === 'down' ? 1 : -1)
        if (next) {
          setChosen(next)
          document.getElementById(`row-${next}`)?.scrollIntoView({ block: 'nearest' })
        }
      }
      if (action === 'open' && selected) navigate(tickerHref(selected))
      if ((action === 'buy' || action === 'sell') && selected) setRequest((r) => ({ side: action, n: (r?.n ?? 0) + 1, ticker: selected }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tickers, selected])

  return (
    <div className="terminal">
      {data && <StatusStrip board={data} nowMs={nowMs} />}
      {error && <p className="error" role="alert">{data ? `Showing the last prices we have. ${error}` : error}</p>}
      {!data && !error && <div className="skeleton skeleton-rows" aria-busy="true" aria-label="Loading the terminal" />}
      {data && (
        <div className="terminal-grid">
          <section className="terminal-main" aria-labelledby="terminal-title">
            <div className="terminal-head">
              <h1 id="terminal-title">Every stock, against Wall Street's last price</h1>
              <div className="terminal-tools">
                <div role="tablist" aria-label="Show" className="text-tabs">
                  {FILTERS.map((f) => (
                    <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}>
                      {f.label}
                    </button>
                  ))}
                </div>
                <label className="find">
                  <span aria-hidden="true">/</span>
                  <input ref={findRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a stock" aria-label="Find a stock" />
                </label>
              </div>
            </div>
            <StockTable rows={visible} selected={selected} onSelect={setChosen} onOpen={(t) => navigate(tickerHref(t))} />
            <p className="key-hints">
              <span><kbd>↑</kbd> <kbd>↓</kbd> move</span>
              <span><kbd>Enter</kbd> open</span>
              <span><kbd>B</kbd> buy</span>
              <span><kbd>S</kbd> sell</span>
              <span><kbd>/</kbd> find</span>
              <span className="key-note">Dashed: the 1% call line. Full colour: past it.</span>
            </p>
          </section>
          {row && <SidePanel row={row} request={request?.ticker === row.ticker ? request : null} />}
        </div>
      )}
    </div>
  )
}
