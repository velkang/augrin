import { describe, expect, it } from 'vitest'
import { filterRows, moveSelection, shortcutOf } from '../src/lib/terminal'
import type { BoardRow } from '../src/lib/types'

const row = (ticker: string, gap: number | null, o: Partial<BoardRow> = {}): BoardRow => ({
  ticker, symbol: `${ticker}c`, status: 'ok', gap, gapBps: null, direction: null, headline: gap !== null && Math.abs(gap) >= 0.01,
  liquidity: 'ok', oracleLabel: '', staleBeforeClose: false, note: null, poolPrice: 1, feedPrice: 1, multiplier: 1, depthUsd: 1,
  volume24hUsd: null, spark: [], ...o,
})

const rows = [row('SNDK', -0.0118), row('NVDA', -0.0062), row('MSFT', 0.0055), row('AMZN', 0.0004), row('MSTR', null, { status: 'paused' })]
const tickers = (rs: readonly BoardRow[]) => rs.map((r) => r.ticker)

describe('filterRows', () => {
  it('filters by line and side', () => {
    expect(tickers(filterRows(rows, 'all', ''))).toEqual(['SNDK', 'NVDA', 'MSFT', 'AMZN', 'MSTR'])
    expect(tickers(filterRows(rows, 'past', ''))).toEqual(['SNDK'])
    expect(tickers(filterRows(rows, 'below', ''))).toEqual(['SNDK', 'NVDA'])
    expect(tickers(filterRows(rows, 'above', ''))).toEqual(['MSFT', 'AMZN'])
  })

  it('finds by ticker or company name, ignoring case', () => {
    expect(tickers(filterRows(rows, 'all', 'san'))).toEqual(['SNDK'])
    expect(tickers(filterRows(rows, 'all', 'ms'))).toEqual(['MSFT', 'MSTR'])
    expect(tickers(filterRows(rows, 'all', '  nvidia '))).toEqual(['NVDA'])
    expect(tickers(filterRows(rows, 'below', 'amazon'))).toEqual([])
  })
})

describe('moveSelection', () => {
  const list = ['SNDK', 'NVDA', 'MSFT']
  it('steps through the visible rows and stops at the ends', () => {
    expect(moveSelection(list, 'SNDK', 1)).toBe('NVDA')
    expect(moveSelection(list, 'MSFT', 1)).toBe('MSFT')
    expect(moveSelection(list, 'SNDK', -1)).toBe('SNDK')
  })
  it('starts at the top when the selection is not visible', () => {
    expect(moveSelection(list, 'AMZN', 1)).toBe('SNDK')
    expect(moveSelection([], 'AMZN', 1)).toBeNull()
  })
})

describe('shortcutOf', () => {
  it('maps keys to actions, and ignores them while typing or with modifiers', () => {
    expect(shortcutOf({ key: 'ArrowDown', typing: false, modified: false })).toBe('down')
    expect(shortcutOf({ key: 'j', typing: false, modified: false })).toBe('down')
    expect(shortcutOf({ key: 'ArrowUp', typing: false, modified: false })).toBe('up')
    expect(shortcutOf({ key: 'Enter', typing: false, modified: false })).toBe('open')
    expect(shortcutOf({ key: 'b', typing: false, modified: false })).toBe('buy')
    expect(shortcutOf({ key: 'S', typing: false, modified: false })).toBe('sell')
    expect(shortcutOf({ key: '/', typing: false, modified: false })).toBe('find')
    expect(shortcutOf({ key: 'b', typing: true, modified: false })).toBeNull()
    expect(shortcutOf({ key: 'Escape', typing: true, modified: false })).toBe('clear')
    expect(shortcutOf({ key: 'b', typing: false, modified: true })).toBeNull()
    expect(shortcutOf({ key: 'x', typing: false, modified: false })).toBeNull()
  })
})
