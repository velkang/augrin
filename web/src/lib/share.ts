/** Share cards: the words that go with each card, and the small page X reads for its preview. */
import { briefStory, companyOf } from './brief'
import { formatPrice } from './format'
import type { CardData } from './types'

export interface CardSummary {
  readonly title: string
  readonly description: string
  /** Where a person lands after the preview. */
  readonly path: string
}

const pct = (x: number) => `${(Math.abs(x) * 100).toFixed(2)}%`

const VERDICT: Readonly<Record<string, string>> = {
  hit: 'It was right.', miss: 'It missed.', flat: 'The open was flat.', void: 'The call was voided.', pending: 'It settles at the open.',
}

export function cardSummary(card: CardData): CardSummary {
  if (card.kind === 'brief') {
    const story = briefStory(card.rows, card.market)
    return { title: story.headline, description: story.lede, path: '/' }
  }
  if (card.kind === 'stock') {
    const { row } = card
    const gap = row.gap ?? 0
    return {
      title: `${companyOf(row.ticker)}, ${pct(gap)} ${gap < 0 ? 'below' : 'above'} Wall Street's last price`,
      description: `On Base: ${formatPrice(row.poolPrice)}. Wall Street: ${formatPrice(row.feedPrice)}.`,
      path: `/t/${row.ticker}`,
    }
  }
  const { call } = card
  return {
    title: `Augrin called ${companyOf(call.ticker)} ${call.direction === 'up' ? 'higher' : 'lower'}. ${VERDICT[call.outcome] ?? ''}`.trim(),
    description: 'Called onchain before the open, settled from Chainlink by anyone.',
    path: '/calls',
  }
}

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ESCAPES[ch])

/** The page behind a share link: what X (and others) read for the preview, then a redirect for people. */
export function shareHtml(card: CardData, origin: string): string {
  const { title, description, path } = cardSummary(card)
  const image = `${origin}/api/cards/${encodeURIComponent(card.id)}.png`
  const target = `${origin}${path}`
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(title)} · Augrin</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Augrin">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0; url=${esc(target)}">
</head><body><p><a href="${esc(target)}">${esc(title)}</a></p></body></html>`
}

/** "Post on X" with the text and the share link filled in. */
export const xIntentUrl = (text: string, url: string): string => `https://x.com/intent/post?${new URLSearchParams({ text, url })}`
