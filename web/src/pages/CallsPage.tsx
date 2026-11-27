import { Link } from '../components/Link'
import { usePolling } from '../hooks/use-polling'
import { TxLink } from '../components/TxLink'
import { basescanAddress, callHeadline, callShareText, hitRateText, outcomeLabel } from '../lib/calls'
import { companyOf } from '../lib/brief'
import { ShareButton } from '../components/ShareButton'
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
        {call.isAugrin && <ShareButton request={{ kind: 'call', callId: call.callId }} text={callShareText(call, companyOf(call.ticker))} />}
      </div>
    </li>
  )
}

export function CallsPage() {
  const { data, error } = usePolling<TrackRecord>('/api/calls', REFRESH_MS)
  return (
    <>
      <section className="page-hero">
        <p className="kicker">Calls</p>
        <h1>Written before the open. Settled by anyone.</h1>
        <p>
          Sunday 7:30 PM ET: every stock 1% or more from Wall Street's last price gets a call on{' '}
          {data ? (
            <a href={basescanAddress(data.callLog)} target="_blank" rel="noreferrer">CallLog</a>
          ) : (
            'CallLog'
          )}
          . Chainlink's first price after the open settles it. Nothing can be edited or deleted.
        </p>
      </section>
      {error && !data && <p className="error" role="alert">{error}</p>}
      {data && (
        <>
          <dl className="record">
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
            <p className="panel">No calls yet. The first ones go in on Sunday at 7:30 PM ET.</p>
          ) : (
            <ul className="calls-list">
              {data.calls.map((c) => (
                <CallItem key={c.callId} call={c} />
              ))}
            </ul>
          )}
          <p className="footnote">
            <span>Hit rate: Augrin's calls under its rule. Flat counts as a miss; void calls don't count.</span>
            <Link href="/accuracy">How accurate is this?</Link>
          </p>
        </>
      )}
    </>
  )
}
