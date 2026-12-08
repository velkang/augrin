import { lazy, Suspense, useCallback, useState } from 'react'
import { companyOf, etLabel } from '../../lib/brief'
import type { Market, OnchainGap } from '../../lib/types'
import { callWindow } from '../../lib/user-calls'
import type { SheetPhase } from '../../wallet/CallSheet'

const CallSheet = lazy(() => import('../../wallet/CallSheet'))

interface YourCallProps {
  readonly ticker: string
  readonly market: Market
  readonly onchain: OnchainGap | null
  readonly nowMs: number
}

/**
 * Anyone's own call on this stock: higher or lower at the next open, written to CallLog from their wallet. The
 * direction locks while a call is in flight, the sheet stays even if the window closes meanwhile, and after a call
 * goes in there is no second one from this page.
 */
export function YourCall({ ticker, market, onchain, nowMs }: YourCallProps) {
  const [direction, setDirection] = useState<'up' | 'down' | null>(null)
  const [phase, setPhase] = useState<SheetPhase>('idle')
  const onPhase = useCallback((p: SheetPhase) => setPhase(p), [])
  const callWin = callWindow({ market, feedUpdatedAt: onchain?.feedUpdatedAt ?? null, paused: onchain?.paused ?? false, nowMs })
  const company = companyOf(ticker)
  const inFlight = phase !== 'idle'
  const resolveAfter = callWin.open ? callWin.resolveAfter : null
  const [lockedAfter, setLockedAfter] = useState<number | null>(null)
  const settleAt = lockedAfter ?? resolveAfter

  const choose = (d: 'up' | 'down') => {
    if (inFlight) return
    setDirection(d)
    setLockedAfter(resolveAfter)
  }

  return (
    <section className="panel your-call" aria-labelledby="your-call-title">
      <h2 id="your-call-title">Your call</h2>
      {!callWin.open && !inFlight ? (
        <p className="muted">
          {callWin.reason}
          {callWin.opensAtMs ? ` Opens ${etLabel(callWin.opensAtMs)} ET.` : ''}
        </p>
      ) : (
        <>
          {phase !== 'done' && settleAt !== null && (
            <>
              <p>
                Which way will {company} open on {etLabel(settleAt * 1000)} ET? Your call goes onchain next to Augrin's, and anyone can settle it.
              </p>
              <div className="trade-sides" role="group" aria-label="Your call">
                {(['up', 'down'] as const).map((d) => (
                  <button key={d} type="button" aria-pressed={direction === d} disabled={inFlight} className={`seg${direction === d ? ' seg-on' : ''}`} onClick={() => choose(d)}>
                    {d === 'up' ? 'Higher' : 'Lower'}
                  </button>
                ))}
              </div>
            </>
          )}
          {direction && settleAt !== null && (
            <Suspense fallback={<div className="quote quote-loading" aria-busy="true" aria-label="Loading" />}>
              <CallSheet key={direction} mode="make" ticker={ticker} company={company} direction={direction} resolveAfter={settleAt} onPhase={onPhase} />
            </Suspense>
          )}
        </>
      )}
    </section>
  )
}
