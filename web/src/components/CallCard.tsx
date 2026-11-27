import { callHeadline, callShareText, isRecentCall, outcomeLabel } from '../lib/calls'
import { companyOf } from '../lib/brief'
import { ShareButton } from './ShareButton'
import { formatGap, formatPrice } from '../lib/format'
import type { CallView, PreOpenRead } from '../lib/types'
import { Link } from './Link'
import { TxLink } from './TxLink'

const etTime = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' })
const at = (seconds: number): string => `${etTime.format(seconds * 1000)} ET`

function Settled({ call }: { readonly call: CallView }) {
  const { text, tone } = outcomeLabel(call.outcome)
  return (
    <p className={`call-outcome tone-${tone}`}>
      {text}
      {call.resolvedPrice !== null && call.resolvedUpdatedAt !== null && (
        <span className="muted"> · first oracle price after the open {formatPrice(call.resolvedPrice)} ({at(call.resolvedUpdatedAt)})</span>
      )}
    </p>
  )
}

/** Augrin's direction call for this weekend, settled onchain from Chainlink by anyone. */
export function CallCard({ call, nowMs }: { readonly call: CallView | null; readonly nowMs: number }) {
  if (!call || !isRecentCall(call, nowMs)) return null
  return (
    <section className="call" aria-labelledby="call-title">
      <h2 id="call-title">Augrin's call</h2>
      <p className={`call-headline tone-${call.direction}`}>{callHeadline(call)}</p>
      <p className="call-meta muted">
        Made {at(call.committedAt)} at a {formatGap(call.gapAtCommit).text} onchain gap · against the last oracle price {formatPrice(call.refPrice)} (
        {at(call.refUpdatedAt)})
        {call.lowConfidence && <strong className="call-low"> · Low confidence (long weekend)</strong>}
      </p>
      {call.outcome === 'pending' ? <p className="call-outcome muted">Settles from the first oracle price at or after {at(call.resolveAfter)}. Anyone can settle it.</p> : <Settled call={call} />}
      <p className="call-links">
        <Link href="/calls">All calls</Link>
        <TxLink hash={call.commitTx} label="Committed onchain" />
        <TxLink hash={call.resolveTx} label="Settled onchain" />
        <ShareButton request={{ kind: 'call', callId: call.callId }} text={callShareText(call, companyOf(call.ticker))} label="Share this call" />
      </p>
    </section>
  )
}

/** The 9:00 ET gap: shown on trading days, always labelled, never a call. */
export function PreOpenCard({ read }: { readonly read: PreOpenRead | null }) {
  if (!read) return null
  const { text, tone } = formatGap(read.gap)
  return (
    <section className="preopen" aria-label="Pre-open read">
      <p>
        <strong>Pre-open read</strong> <span className={`pill pill-${tone}`}>{text}</span> at {at(read.minuteTs)}: Base {formatPrice(read.poolPrice)} vs last oracle price{' '}
        {formatPrice(read.feedPrice)}
      </p>
      <p className="muted preopen-note">Includes pre-market trading. Not a call, and not counted in the track record.</p>
    </section>
  )
}
