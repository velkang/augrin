import { Link } from '../components/Link'
import { usePolling } from '../hooks/use-polling'
import { hitRateText } from '../lib/calls'
import type { TrackRecord } from '../lib/types'

/** From docs/prototypes/backtest-result.md (run 2026-11-21): Sunday-evening gap of 1%+ vs the direction of the next open. */
const BACKTEST: readonly { readonly set: string; readonly hits: number; readonly of: number; readonly note: string }[] = [
  { set: 'Tokenized stocks on Solana, 25 weekends', hits: 46, of: 55, note: 'The longest weekend history there is.' },
  { set: 'Base, since the deep pools (Oct 22)', hits: 9, of: 10, note: 'The pools Augrin reads today. Small sample.' },
  { set: 'Base, all pools, 12 weekends', hits: 23, of: 35, note: 'Before Oct 22, thin pools were no better than chance.' },
  { set: 'Solana, long weekends left out', hits: 42, of: 47, note: 'Why long-weekend calls are marked low confidence.' },
]

const pct = (hits: number, of: number) => Math.round((hits / of) * 100)

/** The evidence: how often a 1%+ weekend gap called the open, in testing and live. */
export function AccuracyPage() {
  const { data } = usePolling<TrackRecord>('/api/calls', 60_000)
  return (
    <>
      <section className="page-hero">
        <p className="kicker">Track record</p>
        <h1>About three times in four.</h1>
        <p>When a stock's weekend gap was 1% or more on Sunday evening, the next open moved the same way. Direction, not size.</p>
      </section>
      <section className="section" aria-labelledby="tested">
        <div className="section-head">
          <h2 id="tested">Tested before the first call</h2>
          <span className="muted">gap ≥ 1% · direction of the next open</span>
        </div>
        <ul className="accuracy-list">
          {BACKTEST.map((b) => (
            <li key={b.set}>
              <strong>{b.set}</strong>
              <span className="num">
                {b.hits} of {b.of} · <strong>{pct(b.hits, b.of)}%</strong>
              </span>
              <span className="bar" aria-hidden="true">
                <span style={{ width: `${pct(b.hits, b.of)}%` }} />
              </span>
              <span className="accuracy-note">{b.note}</span>
            </li>
          ))}
          <li>
            <strong>Live on Base</strong>
            <span className="num">{data ? hitRateText(data.augrin) : '…'}</span>
            <span className="accuracy-note">
              Every call is onchain. <Link href="/calls">See them all</Link>
            </span>
          </li>
        </ul>
      </section>
      <section className="prose">
        <h2>Why 1%?</h2>
        <p>Smaller gaps are mostly noise from thin weekend trading. The gap at the moment of each call is stored onchain, so anyone can check the rule was followed.</p>
        <h2>What it is not</h2>
        <p>Not advice, and not a forecast of how far. The 9:00 AM pre-open read is shown but never counted: by then pre-market trading leads the price.</p>
      </section>
    </>
  )
}
