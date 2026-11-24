import { Fragment } from 'react'
import { usePolling } from '../hooks/use-polling'
import { splitCitations } from '../lib/citations'
import type { Explanation, ExplanationView } from '../lib/types'

const REFRESH_MS = 60_000
const timeEt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' })
const TRIGGER: Record<Explanation['trigger'], string> = { gap: 'Gap of 1.5% or more', move: 'Moved 1% or more within an hour' }

function Bullet({ text, explanation }: { readonly text: string; readonly explanation: Explanation }) {
  return (
    <li>
      {splitCitations(text).map((part, i) => {
        if ('text' in part) return <Fragment key={i}>{part.text}</Fragment>
        const source = explanation.sources.find((s) => s.ref === part.ref)
        return source ? (
          <a key={i} className="cite" href={`#source-${part.ref}`} aria-label={`Source ${part.ref}: ${source.headline}`}>
            {part.ref}
          </a>
        ) : null
      })}
    </li>
  )
}

function Body({ explanation }: { readonly explanation: Explanation }) {
  if (explanation.noClearNews) return <p className="explain-none">{explanation.bullets[0]}</p>
  return (
    <>
      <ul className="explain-bullets">
        {explanation.bullets.map((b, i) => (
          <Bullet key={i} text={b} explanation={explanation} />
        ))}
      </ul>
      <ol className="explain-sources">
        {explanation.sources.map((s) => (
          <li key={s.ref} id={`source-${s.ref}`} value={s.ref}>
            <a href={s.url} target="_blank" rel="noreferrer nofollow">
              {s.headline}
            </a>{' '}
            <span className="muted">
              {s.source} · {timeEt.format(s.publishedAt * 1000)} ET
            </span>
          </li>
        ))}
      </ol>
    </>
  )
}

function quietText(view: ExplanationView): string {
  if (view.note) return view.note
  return 'Nothing to explain right now: the gap is inside the noise, or Wall Street is open.'
}

/** "Why the gap?" — AI-written from the headlines it cites; never shown without its sources. */
export function ExplanationCard({ ticker }: { readonly ticker: string }) {
  const { data, error } = usePolling<ExplanationView>(`/api/tickers/${encodeURIComponent(ticker)}/explanation`, REFRESH_MS)
  if (!data) return <section className="explain explain-loading" aria-busy={!error} aria-label="Loading the explanation" />
  const e = data.explanation
  return (
    <section className="explain" aria-labelledby="explain-title">
      <h2 id="explain-title">Why the gap?</h2>
      {e ? (
        <>
          <p className="muted explain-meta">
            {TRIGGER[e.trigger]} · written {timeEt.format(e.createdAt)} ET · confidence {e.confidence}
            {data.status !== 'ready' ? ' · earlier this closure' : ''}
          </p>
          <Body explanation={e} />
          <p className="muted explain-note">Written by AI from the headlines listed; check them before acting.</p>
        </>
      ) : (
        <p className="muted">{data.status === 'quiet' ? quietText(data) : (data.note ?? 'Explanation unavailable right now.')}</p>
      )}
    </section>
  )
}
