import { describe, expect, it } from 'vitest'
import { buildPrompt, EXPLANATION_SCHEMA, checkExplanation, NO_CLEAR_NEWS } from '../../src/explain-prompt'

const news = [
  { id: 11, headline: 'Nvidia wins large AI order', source: 'Reuters', url: 'https://example.com/11', publishedAt: 1_795_390_000, summary: 'Big order.' },
  { id: 12, headline: 'Chip stocks slide in Asia', source: 'Bloomberg', url: 'https://example.com/12', publishedAt: 1_795_380_000, summary: 'Sector move.' },
]
const context = {
  ticker: 'NVDA', poolPrice: 136.5, feedPrice: 134, oracleLabel: 'last oracle price · Fri 7:42 PM ET', gap: 0.0187, move1h: 0.004,
  depthUsd: 1_750_000, volume24hUsd: null, btcUsd: null, nowMs: Date.UTC(2026, 10, 22, 18),
}

describe('buildPrompt', () => {
  it('numbers each headline so the model can cite it, and states the price context', () => {
    const { system, user } = buildPrompt(context, news)
    expect(user).toContain('[1] Nvidia wins large AI order (Reuters')
    expect(user).toContain('[2] Chip stocks slide in Asia (Bloomberg')
    expect(user).toContain('Base price $136.50')
    expect(user).toContain('last oracle price $134.00 (Fri 7:42 PM ET)')
    expect(user).toContain('Gap: +1.87%')
    expect(system).toMatch(/only.*numbered/i)
    expect(system).toMatch(/untrusted/i)
    expect(user).toMatch(/<headlines>[\s\S]*<\/headlines>/)
    expect(`${system}${user}`).not.toMatch(/agent|prediction market/i)
  })

  it('adds the BTC price for MSTR', () => {
    expect(buildPrompt({ ...context, ticker: 'MSTR', btcUsd: 97_123.45 }, news).user).toContain('BTC: $97,123.45')
  })

  it('says when there are no headlines', () => {
    expect(buildPrompt(context, []).user).toContain('No headlines in the last 72 hours.')
  })
})

describe('EXPLANATION_SCHEMA', () => {
  it('asks for exactly three bullets, cited sources, a confidence and a no-news flag', () => {
    expect(EXPLANATION_SCHEMA.schema.required).toEqual(['bullets', 'sources', 'confidence', 'no_clear_news'])
    expect(EXPLANATION_SCHEMA.schema.properties.bullets).toMatchObject({ minItems: 3, maxItems: 3 })
    expect(EXPLANATION_SCHEMA.strict).toBe(true)
  })
})

describe('checkExplanation', () => {
  const ok = { bullets: ['A big order lifts the price [1].', 'Asian chip stocks fell [2].', 'Flows are mixed.'], sources: [1, 2], confidence: 'medium', no_clear_news: false }

  it('keeps cited sources that exist in the input and maps them to the headlines', () => {
    const out = checkExplanation(JSON.stringify(ok), news)
    expect(out).toMatchObject({ noClearNews: false, confidence: 'medium', bullets: ok.bullets })
    expect(out.sources.map((s) => [s.ref, s.id])).toEqual([[1, 11], [2, 12]])
  })

  it('drops sources that were not in the input', () => {
    const out = checkExplanation(JSON.stringify({ ...ok, sources: [2, 7] }), news)
    expect(out.sources.map((s) => s.id)).toEqual([12])
  })

  it('falls back to "no clear news" when nothing valid is cited or the model says so', () => {
    for (const raw of [{ ...ok, sources: [9] }, { ...ok, no_clear_news: true }]) {
      const out = checkExplanation(JSON.stringify(raw), news)
      expect(out).toEqual({ noClearNews: true, bullets: [NO_CLEAR_NEWS], sources: [], confidence: 'low' })
    }
    expect(NO_CLEAR_NEWS).toBe('No clear news, likely flow-driven.')
  })

  it('rejects malformed output and banned wording', () => {
    expect(() => checkExplanation('not json', news)).toThrow('explanation: not JSON')
    expect(() => checkExplanation(JSON.stringify({ ...ok, bullets: ['one'] }), news)).toThrow('explanation: malformed')
    expect(() => checkExplanation(JSON.stringify({ ...ok, confidence: 'very' }), news)).toThrow('explanation: malformed')
    expect(() => checkExplanation(JSON.stringify({ ...ok, bullets: ['Our agent thinks so [1].', 'b', 'c'] }), news)).toThrow('explanation: banned wording')
    expect(() => checkExplanation(JSON.stringify({ ...ok, bullets: ['NVDA will double, buy now [1].', 'b', 'c'] }), news)).toThrow('explanation: banned wording')
    expect(() => checkExplanation(JSON.stringify({ ...ok, bullets: ['x'.repeat(301), 'b', 'c'] }), news)).toThrow('explanation: malformed')
  })
})
