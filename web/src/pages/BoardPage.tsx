import { Dateline } from '../components/brief/Dateline'
import { GapChart } from '../components/brief/GapChart'
import { Watch } from '../components/brief/Watch'
import { ShareButton } from '../components/ShareButton'
import { useNow } from '../hooks/use-now'
import { usePolling } from '../hooks/use-polling'
import { briefStory, countdownWords, etLabel, oneToWatch } from '../lib/brief'
import type { Board } from '../lib/types'

const REFRESH_MS = 30_000

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the brief">
      <div className="skeleton skeleton-hero" />
      <div className="skeleton skeleton-rows" />
    </div>
  )
}

function Hero({ board, nowMs }: { readonly board: Board; readonly nowMs: number }) {
  const story = briefStory(board.rows, board.market)
  return (
    <section className="brief-hero">
      <div>
        <p className="kicker">{story.kicker}</p>
        <h1>{story.headline}</h1>
        <p className="lede">{story.lede}</p>
        <p className="share-row">
          <ShareButton request={{ kind: 'brief' }} text={story.headline} label="Share the brief" />
        </p>
      </div>
      <aside className="call-aside" aria-label="Augrin's next calls">
        <span className="muted">Augrin's calls</span>
        <span className="when">{etLabel(board.nextCallMs)}</span>
        <span className="muted">{countdownWords(board.nextCallMs - nowMs)}</span>
      </aside>
    </section>
  )
}

/** The weekend brief: the news in one headline, every gap on one chart, the one to watch and what happens next. */
export function BoardPage() {
  const { data, error } = usePolling<Board>('/api/board', REFRESH_MS)
  const nowMs = useNow(60_000)
  const watch = data ? oneToWatch(data.rows) : null
  return (
    <>
      {data && <Dateline market={data.market} nowMs={nowMs} />}
      {error && <p className="error" role="alert">{data ? `Showing the last prices we have. ${error}` : error}</p>}
      {!data && !error && <Skeleton />}
      {data && data.rows.length === 0 && <p className="muted">No prices recorded yet.</p>}
      {data && data.rows.length > 0 && (
        <>
          <Hero board={data} nowMs={nowMs} />
          <GapChart rows={data.rows} />
          {watch && !data.market.open && <Watch row={watch} market={data.market} nextCallMs={data.nextCallMs} nextSettleMs={data.nextSettleMs} nowMs={nowMs} />}
          <p className="footnote">
            <span>Gap = Base price ÷ Wall Street's last price − 1. At 1% or more it called the open 46 of 55 times in testing.</span>
            <span>Not advice. Not for US persons.</span>
          </p>
        </>
      )}
    </>
  )
}
