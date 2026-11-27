import { describe, expect, it } from 'vitest'
import { cardSummary, shareHtml, xIntentUrl } from '../src/lib/share'
import type { BoardRow, CallView, CardData, Market } from '../src/lib/types'

const market: Market = {
  open: false, phase: 'weekend', sessionOpenMs: 0, lastCloseMs: 0, nextOpenMs: Date.UTC(2026, 10, 30, 14, 30),
  nextCloseMs: Date.UTC(2026, 10, 30, 21), closedHours: 65.5, longWeekend: false,
}
const row = (ticker: string, gap: number): BoardRow => ({
  ticker, symbol: `${ticker}c`, status: 'ok', gap, gapBps: null, direction: null, headline: Math.abs(gap) >= 0.01, liquidity: 'ok',
  oracleLabel: '', staleBeforeClose: false, note: null, poolPrice: 605.46, feedPrice: 612.7, multiplier: 8, depthUsd: 1e6, volume24hUsd: null, spark: [],
})
const call: CallView = {
  callId: 3, ticker: 'SNDK', direction: 'down', outcome: 'hit', author: '0xa', isAugrin: true, counted: true, lowConfidence: false,
  committedAt: 1, resolveAfter: 2, gapAtCommit: -0.0118, refPrice: 612.7, refUpdatedAt: 1, resolvedPrice: 600, resolvedUpdatedAt: 3,
  resolver: '0xb', commitTx: '0x1', resolveTx: '0x2', reasonHash: '0x', reason: null,
}

const brief: CardData = { kind: 'brief', id: 'brief-1', createdAt: 0, market, nextCallMs: 0, rows: [row('SNDK', -0.0118), row('AMZN', 0.0004)] }
const stock: CardData = { kind: 'stock', id: 'stock-SNDK-1', createdAt: 0, market, nextCallMs: 0, row: row('SNDK', -0.0118) }
const callCard: CardData = { kind: 'call', id: 'call-3-hit', createdAt: 0, call }

describe('cardSummary', () => {
  it('titles each card and says where it leads', () => {
    expect(cardSummary(brief)).toEqual({
      title: 'SanDisk is the only stock past the line.',
      description: "On Base it trades 1.18% below Wall Street's last price. The other one sits within 0.04%.",
      path: '/',
    })
    expect(cardSummary(stock)).toEqual({ title: "SanDisk, 1.18% below Wall Street's last price", description: 'On Base: $605.46. Wall Street: $612.70.', path: '/t/SNDK' })
    expect(cardSummary(callCard)).toEqual({ title: 'Augrin called SanDisk lower. It was right.', description: 'Called onchain before the open, settled from Chainlink by anyone.', path: '/calls' })
  })
})

describe('shareHtml', () => {
  it('gives X a large image card and sends people on', () => {
    const html = shareHtml(stock, 'https://augrin.velkan.xyz')
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">')
    expect(html).toContain('<meta property="og:image" content="https://augrin.velkan.xyz/api/cards/stock-SNDK-1.png">')
    expect(html).toContain('<meta property="og:title" content="SanDisk, 1.18% below Wall Street&#39;s last price">')
    expect(html).toContain('<meta http-equiv="refresh" content="0; url=https://augrin.velkan.xyz/t/SNDK">')
  })

  it('escapes everything it writes', () => {
    const evil: CardData = { ...callCard, id: 'call-3-hit"><script>', call: { ...call, ticker: '<b>' } }
    const html = shareHtml(evil, 'https://augrin.velkan.xyz')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<b>')
  })
})

describe('xIntentUrl', () => {
  it('builds a post with the text and the share link', () => {
    expect(xIntentUrl('SanDisk is past the line.', 'https://augrin.velkan.xyz/s/brief-1')).toBe(
      'https://x.com/intent/post?text=SanDisk+is+past+the+line.&url=https%3A%2F%2Faugrin.velkan.xyz%2Fs%2Fbrief-1',
    )
  })
})
