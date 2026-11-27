import { describe, expect, it } from 'vitest'
import { parseRoute, tickerHref } from '../src/lib/route'

describe('parseRoute', () => {
  it('maps paths to pages', () => {
    expect(parseRoute('/')).toEqual({ page: 'board' })
    expect(parseRoute('/t/nvda')).toEqual({ page: 'ticker', ticker: 'NVDA' })
    expect(parseRoute('/t/GOOGL/')).toEqual({ page: 'ticker', ticker: 'GOOGL' })
    expect(parseRoute('/t/')).toEqual({ page: 'not-found' })
    expect(parseRoute('/t/bad$')).toEqual({ page: 'not-found' })
    expect(parseRoute('/elsewhere')).toEqual({ page: 'not-found' })
    expect(parseRoute('/calls')).toEqual({ page: 'calls' })
    expect(parseRoute('/terminal/')).toEqual({ page: 'terminal' })
    expect(parseRoute('/card/stock-SNDK-2117493')).toEqual({ page: 'card', id: 'stock-SNDK-2117493' })
    expect(parseRoute('/card/../x')).toEqual({ page: 'not-found' })
    expect(parseRoute('/accuracy/')).toEqual({ page: 'accuracy' })
  })
  it('builds ticker links', () => {
    expect(tickerHref('NVDA')).toBe('/t/NVDA')
  })
})
