import type { ReactNode } from 'react'
import { briefStory, companyOf, etLabel, featurePaths, gapBar, GAP_SCALE } from '../../lib/brief'
import { formatPrice } from '../../lib/format'
import type { CardData } from '../../lib/types'

const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const madeAt = (ms: number) => `${dayFmt.format(ms).replace(/ /g, ' ')} ET`
const signed = (gap: number) => `${gap > 0 ? '+' : gap < 0 ? '−' : ''}${(Math.abs(gap) * 100).toFixed(2)}%`
const LINE_PCT = (0.01 / GAP_SCALE) * 50

/** Every card: paper, the wordmark, one story, and where to read more. */
function Frame({ kicker, createdAt, children }: { readonly kicker: string; readonly createdAt: number; readonly children: ReactNode }) {
  return (
    <div className="card">
      <header className="card-top">
        <span className="card-mark">Augrin</span>
        <span className="card-kicker">{kicker}</span>
      </header>
      <div className="card-body">{children}</div>
      <footer className="card-foot">
        <span>augrin.velkan.xyz</span>
        <span>{madeAt(createdAt)}</span>
      </footer>
    </div>
  )
}

function BriefCard({ card }: { readonly card: Extract<CardData, { kind: 'brief' }> }) {
  const story = briefStory(card.rows, card.market)
  const rows = card.rows.filter((r) => r.status === 'ok' && r.gap !== null).slice(0, 7)
  return (
    <Frame kicker={story.kicker} createdAt={card.createdAt}>
      <div className="card-split">
        <div>
          <h1 className="card-headline">{story.headline}</h1>
          <p className="card-lede">{story.lede}</p>
        </div>
        <ul className="card-gaps">
          {rows.map((r) => {
            const bar = gapBar(r.gap ?? 0)
            return (
              <li key={r.ticker}>
                <span className="card-gap-name">{companyOf(r.ticker)}</span>
                <span className="card-gap-track">
                  <span className="gap-line" style={{ left: `${50 - LINE_PCT}%` }} />
                  <span className="gap-line" style={{ left: `${50 + LINE_PCT}%` }} />
                  <span className={`gap-bar ${bar.dir}${r.headline ? ' past' : ''}`} style={{ left: `${bar.left}%`, width: `${bar.width}%` }} />
                </span>
                <span className={`card-gap-value tone-${(r.gap ?? 0) < 0 ? 'down' : 'up'}`}>{signed(r.gap ?? 0)}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </Frame>
  )
}

function StockCard({ card }: { readonly card: Extract<CardData, { kind: 'stock' }> }) {
  const { row } = card
  const gap = row.gap ?? 0
  const { pool, wallY } = featurePaths(row.spark, row.feedPrice, 1080, 190)
  const past = row.headline && !card.market.open
  return (
    <Frame kicker={`${row.ticker} on Base`} createdAt={card.createdAt}>
      <div className="card-stock">
        <h1 className="card-name">{companyOf(row.ticker)}</h1>
        <p className="card-quote">
          <span className={`tone-${gap < 0 ? 'down' : 'up'}`}>{signed(gap)}</span>
          <span className="card-quote-text">
            {gap < 0 ? 'below' : 'above'} Wall Street's last price · {formatPrice(row.poolPrice)} vs {formatPrice(row.feedPrice)}
          </span>
        </p>
      </div>
      {pool && (
        <svg className="card-chart" viewBox="0 0 1080 190" preserveAspectRatio="none" aria-hidden="true">
          {wallY !== null && <line x1="0" x2="1080" y1={wallY} y2={wallY} stroke="#9a5b12" strokeWidth="1.5" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />}
          <path d={pool} fill="none" stroke="#16140f" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <p className="card-note">
        {past
          ? `Still 1% or more ${gap < 0 ? 'below' : 'above'} at ${etLabel(card.nextCallMs)} ET? Augrin calls it ${gap < 0 ? 'down' : 'up'}, onchain.`
          : 'Last 48 hours on Base · dashed: Wall Street\'s last price'}
      </p>
    </Frame>
  )
}

const VERDICT: Readonly<Record<string, string>> = {
  hit: 'Called it.', miss: 'Missed.', flat: 'Flat at the open.', void: 'Voided.', pending: 'Settles at the open.',
}

function CallCard({ card }: { readonly card: Extract<CardData, { kind: 'call' }> }) {
  const { call } = card
  const name = companyOf(call.ticker)
  const tone = call.outcome === 'hit' ? 'up' : call.outcome === 'miss' ? 'down' : 'flat'
  return (
    <Frame kicker="Augrin's call" createdAt={card.createdAt}>
      <h1 className="card-headline">
        {name} to open {call.direction === 'up' ? 'higher' : 'lower'}.
      </h1>
      <p className={`card-verdict tone-${tone}`}>{VERDICT[call.outcome]}</p>
      <p className="card-lede">
        Called at a {signed(call.gapAtCommit)} gap against Wall Street's last price, {formatPrice(call.refPrice)}
        {call.resolvedPrice !== null ? `. First price after the open: ${formatPrice(call.resolvedPrice)}.` : '.'}
      </p>
      <p className="card-note">Written onchain before the open. Settled from Chainlink by anyone.</p>
    </Frame>
  )
}

export function CardView({ card }: { readonly card: CardData }) {
  if (card.kind === 'brief') return <BriefCard card={card} />
  if (card.kind === 'stock') return <StockCard card={card} />
  return <CallCard card={card} />
}
