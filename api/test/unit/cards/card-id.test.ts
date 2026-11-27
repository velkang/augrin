import { describe, expect, it } from 'vitest'
import { cardIdOf, parseCardRequest, isCardId } from '../../../src/cards/card-id'

// Fri Nov 27 2026 15:07 UTC; 15-minute bucket = floor(s / 900)
const NOW = Date.UTC(2026, 10, 27, 15, 7)
const BUCKET = Math.floor(NOW / 900_000)

describe('cardIdOf', () => {
  it('reuses one card per 15 minutes for the brief and each stock', () => {
    expect(cardIdOf({ kind: 'brief' }, NOW)).toBe(`brief-${BUCKET}`)
    expect(cardIdOf({ kind: 'stock', ticker: 'SNDK' }, NOW)).toBe(`stock-SNDK-${BUCKET}`)
    expect(cardIdOf({ kind: 'brief' }, NOW + 7 * 60_000)).toBe(`brief-${BUCKET}`)
    expect(cardIdOf({ kind: 'brief' }, NOW + 9 * 60_000)).toBe(`brief-${BUCKET + 1}`)
  })

  it('keeps one card per call and outcome', () => {
    expect(cardIdOf({ kind: 'call', callId: 12, outcome: 'pending' }, NOW)).toBe('call-12-pending')
    expect(cardIdOf({ kind: 'call', callId: 12, outcome: 'hit' }, NOW)).toBe('call-12-hit')
  })
})

describe('isCardId', () => {
  it('accepts only ids this API makes', () => {
    expect(isCardId(`brief-${BUCKET}`)).toBe(true)
    expect(isCardId(`stock-SNDK-${BUCKET}`)).toBe(true)
    expect(isCardId('call-12-pending')).toBe(true)
    expect(isCardId('call-12-maybe')).toBe(false)
    expect(isCardId('stock-sndk-1')).toBe(false)
    expect(isCardId('../secrets')).toBe(false)
    expect(isCardId(`brief-${BUCKET}.png`)).toBe(false)
  })
})

describe('parseCardRequest', () => {
  it('reads a card request body', () => {
    expect(parseCardRequest({ kind: 'brief' })).toEqual({ ok: true, value: { kind: 'brief' } })
    expect(parseCardRequest({ kind: 'stock', ticker: 'sndk' })).toEqual({ ok: true, value: { kind: 'stock', ticker: 'SNDK' } })
    expect(parseCardRequest({ kind: 'call', callId: 7 })).toEqual({ ok: true, value: { kind: 'call', callId: 7 } })
  })

  it.each([
    [null, 'Send a JSON body'],
    [{ kind: 'meme' }, 'kind must be brief, stock or call'],
    [{ kind: 'stock', ticker: 'XYZ' }, 'Unknown ticker'],
    [{ kind: 'call', callId: -1 }, 'callId must be a call number'],
    [{ kind: 'call', callId: '7' }, 'callId must be a call number'],
  ])('rejects %o', (body, error) => {
    expect(parseCardRequest(body)).toEqual({ ok: false, error })
  })
})
