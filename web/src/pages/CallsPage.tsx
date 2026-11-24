import { Link } from '../components/Link'
import { usePolling } from '../hooks/use-polling'
import { TxLink } from '../components/TxLink'
import { basescanAddress, callHeadline, hitRateText, outcomeLabel } from '../lib/calls'
import { formatGap } from '../lib/format'
import { tickerHref } from '../lib/route'
import type { CallView, TrackRecord } from '../lib/types'

const REFRESH_MS = 60_000
const date = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const shortAddress = (a: string): string => `${a.slice(0, 6)}…${a.slice(-4)}`

function CallItem({ call }: { readonly call: CallView }) {
  const { text, tone } = outcomeLabel(call.outcome)
  return (
    <li className="call-row">
      <div className="call-row-main">
        <Link href={tickerHref(call.ticker)} className="row-ticker">
          {call.ticker}
        </Link>
        <span className={`tone-${call.direction}`}>{callHeadline(call)}</span>
        <span className={`call-row-outcome tone-${tone}`}>{text}</span>
      </div>
      <div className="call-row-sub muted">
        {date.format(call.committedAt * 1000)} ET · gap {formatGap(call.gapAtCommit).text}
        {call.lowConfidence && ' · low confidence'}
        {!call.isAugrin && ` · by ${shortAddress(call.author)}`}
        {call.isAugrin && !call.counted && ' · under 1%, not counted'}
        <TxLink hash={call.commitTx} label="commit" />
        <TxLink hash={call.resolveTx} label="settle" />
      </div>
    </li>
  )
}

export function CallsPage() {
  const { data, error } = usePolling<TrackRecord>('/api/calls', REFRESH_MS)
  return (
    <>
      <section className="hero">
        <h1>Calls nobody can rig</h1>
        <p>
          Every Sunday at 19:30 ET, Augrin calls the direction of the next open for each stock whose onchain gap is 1% or more. Each call is written to the{' '}
          {data ? (
            <a href={basescanAddress(data.callLog)} target="_blank" rel="noreferrer">CallLog contract</a>
          ) : (
            'CallLog contract'
          )}{' '}
          on Base before the market opens, and anyone can settle it from Chainlink's first price after the open.
        </p>
      </section>
      {error && !data && <p className="error" role="alert">{error}</p>}
      {data && (
        <>
          <dl className="facts record">
            <div>
              <dt>Augrin's hit rate</dt>
              <dd className="num">{hitRateText(data.augrin)}</dd>
            </div>
            <div>
              <dt>Waiting for the open</dt>
              <dd className="num">{data.augrin.pending}</dd>
            </div>
          </dl>
          {data.calls.length === 0 ? (
            <p className="quiet">No calls yet. The first ones are made on Sunday at 19:30 ET.</p>
          ) : (
            <ul className="rows calls-list">
              {data.calls.map((c) => (
                <CallItem key={c.callId} call={c} />
              ))}
            </ul>
          )}
          <p className="footnote muted">
            Hit rate counts Augrin's calls made under its rule (onchain gap of 1% or more); flat counts as not called. Void calls (a corporate action, or nobody settled
            within 14 days) are not counted. <Link href="/accuracy">How accurate is this?</Link>
          </p>
        </>
      )}
    </>
  )
}
