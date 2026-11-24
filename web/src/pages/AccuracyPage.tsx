import { Link } from '../components/Link'
import { usePolling } from '../hooks/use-polling'
import { hitRateText } from '../lib/calls'
import type { TrackRecord } from '../lib/types'

/** From docs/prototypes/backtest-result.md (run 2026-11-21): Sunday 20:00 ET gap vs the direction of the next open. */
const BACKTEST: readonly { readonly set: string; readonly result: string; readonly note: string }[] = [
  { set: 'xStocks on Solana, 25 weekends', result: '46 of 55 (84%)', note: 'The longest history of weekend-traded stock tokens (May–Nov 2026).' },
  { set: 'Base, main pools since Oct 22', result: '9 of 10 (90%)', note: 'The pools Augrin reads today. A small sample.' },
  { set: 'Base, all pools, 12 weekends', result: '23 of 35 (66%)', note: 'Before Oct 22 only 14 of 25 (56%): thin early pools were no better than chance.' },
  { set: 'xStocks, 3-day weekends excluded', result: '42 of 47 (89%)', note: 'Long weekends are weaker, so Augrin marks those calls "low confidence".' },
]

export function AccuracyPage() {
  const { data } = usePolling<TrackRecord>('/api/calls', 60_000)
  return (
    <>
      <section className="hero">
        <h1>How accurate is this?</h1>
        <p>
          The rule was tested before Augrin made a single call: when a stock token's weekend price is 1% or more away from its last oracle price on Sunday evening, does
          the next open move the same way? It does, about three times in four. It says nothing reliable about how far.
        </p>
      </section>
      <ul className="rows accuracy-list">
        {BACKTEST.map((b) => (
          <li key={b.set} className="call-row">
            <div className="call-row-main">
              <strong>{b.set}</strong>
              <span className="call-row-outcome num">{b.result}</span>
            </div>
            <div className="call-row-sub muted">{b.note}</div>
          </li>
        ))}
        <li className="call-row">
          <div className="call-row-main">
            <strong>Live on Base, from CallLog</strong>
            <span className="call-row-outcome num">{data ? hitRateText(data.augrin) : '…'}</span>
          </div>
          <div className="call-row-sub muted">
            Grows every weekend. <Link href="/calls">See every call</Link>
          </div>
        </li>
      </ul>
      <section className="explain">
        <h2>Why 1%?</h2>
        <p>
          Smaller gaps are mostly noise from thin weekend trading. At 1% or more the backtest called direction 84% of the time on xStocks; at 2% or more, 81–86% on both
          sets. Augrin only calls above 1%, and the gap at the moment of the call is stored onchain, so anyone can check the rule was followed.
        </p>
        <h2>What it is not</h2>
        <p>
          Not advice and not a forecast of size. The 9:00 ET pre-open read is shown on trading days but never counted: by then pre-market trading is under way and the
          onchain price is mostly following it.
        </p>
      </section>
      <p className="footnote muted">Backtest: Chainlink prices on Base and token prices on Solana, Aug–Nov 2026. Method and scripts are in the project repository.</p>
    </>
  )
}
