import { Fragment, useEffect, useState } from 'react'
import { usePolling } from '../hooks/use-polling'
import { splitCitations } from '../lib/citations'
import type { Explanation, ExplanationView } from '../lib/types'

const REFRESH_MS = 60_000
/** While the explanation is being written, check back sooner. */
const PENDING_REFRESH_MS = 10_000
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
              <span className="visually-hidden"> (opens in a new tab)</span>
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

function Message({ view }: { readonly view: ExplanationView }) {
  if (view.status === 'pending') return <p className="muted">Writing the explanation from the latest headlines…</p>
  return <p className="muted">{view.status === 'quiet' ? quietText(view) : (view.note ?? 'Explanation unavailable right now.')}</p>
}

/** "Why the gap?" — AI-written from the headlines it cites; never shown without its sources. */
export function ExplanationCard({ ticker }: { readonly ticker: string }) {
  const path = `/api/tickers/${encodeURIComponent(ticker)}/explanation`
  const [pending, setPending] = useState(false)
  const { data, error } = usePolling<ExplanationView>(path, pending ? PENDING_REFRESH_MS : REFRESH_MS)
  useEffect(() => setPending(data?.status === 'pending'), [data?.status])
  if (!data && error) {
    return (
      <section className="explain" aria-live="polite">
        <h2>Why the gap?</h2>
        <p className="muted">{error}</p>
      </section>
    )
  }
  // Quiet (no trigger, nothing earlier): "Where it stands" already says why there's no explanation.
  if (!data || (data.status === 'quiet' && !data.explanation && !data.note)) return null
  const e = data.explanation
  const trigger = data.trigger ?? e?.trigger ?? null
  return (
    <section className="explain" aria-labelledby="explain-title" aria-live="polite">
      <h2 id="explain-title">Why the gap?</h2>
      {e ? (
        <>
          <p className="muted explain-meta">
            {trigger ? `${TRIGGER[trigger]} · ` : ''}written {timeEt.format(e.createdAt)} ET · confidence {e.confidence}
            {data.status !== 'ready' ? ' · earlier this closure' : ''}
          </p>
          <Body explanation={e} />
          <p className="muted explain-note">Written by AI from the headlines listed; check them before acting.</p>
        </>
      ) : (
        <Message view={data} />
      )}
    </section>
  )
}
