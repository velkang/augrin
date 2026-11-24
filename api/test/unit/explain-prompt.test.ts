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

  it('spells out which side of the oracle price Base is on', () => {
    expect(buildPrompt(context, news).user).toContain('Base is above the last oracle price (a premium).')
    expect(buildPrompt({ ...context, gap: -0.02 }, news).user).toContain('Base is below the last oracle price (a discount).')
    expect(buildPrompt({ ...context, gap: 0.0001 }, news).user).toContain('Base is about level with the last oracle price.')
    expect(buildPrompt({ ...context, gap: null }, news).user).not.toMatch(/Base is (above|below|about level)/)
  })

  it('adds the BTC price for MSTR', () => {
    expect(buildPrompt({ ...context, ticker: 'MSTR', btcUsd: 97_123.45 }, news).user).toContain('BTC: $97,123.45')
  })

  it('says when there are no headlines', () => {
    expect(buildPrompt(context, []).user).toContain('No headlines in the last 72 hours.')
  })
})

describe('EXPLANATION_SCHEMA', () => {
  it('asks for exactly three bullets, quoted evidence, a confidence and a no-news flag', () => {
    expect(EXPLANATION_SCHEMA.schema.required).toEqual(['bullets', 'evidence', 'confidence', 'no_clear_news'])
    expect(EXPLANATION_SCHEMA.schema.properties.bullets).toMatchObject({ minItems: 3, maxItems: 3 })
    expect(EXPLANATION_SCHEMA.schema.properties.evidence.items).toMatchObject({ required: ['ref', 'quote'], additionalProperties: false })
    expect(EXPLANATION_SCHEMA.strict).toBe(true)
  })

  it('tells the model to quote the headline it cites', () => {
    expect(buildPrompt(context, news).system).toMatch(/exact phrase/i)
  })
})

describe('checkExplanation', () => {
  const ok = {
    bullets: ['A big order lifts the price [1].', 'Asian chip stocks fell [2].', 'Flows are mixed.'],
    evidence: [{ ref: 1, quote: 'large AI order' }, { ref: 2, quote: 'chip stocks slide' }],
    confidence: 'medium',
    no_clear_news: false,
  }
  const check = (raw: unknown) => checkExplanation(JSON.stringify(raw), news)
  const noNews = { noClearNews: true, bullets: [NO_CLEAR_NEWS], sources: [], confidence: 'low' }

  it('keeps cited headlines whose quote appears in them, with the quote', () => {
    const out = check(ok)
    expect(out).toMatchObject({ noClearNews: false, confidence: 'medium', bullets: ok.bullets })
    expect(out.sources.map((s) => [s.ref, s.id, s.quote])).toEqual([[1, 11, 'large AI order'], [2, 12, 'chip stocks slide']])
  })

  it('matches quotes against the summary too, ignoring case, spacing and curly quotes', () => {
    const withSummary = [{ ...news[0], summary: 'Nvidia’s  biggest order this year.' }, news[1]]
    const out = checkExplanation(JSON.stringify({ ...ok, evidence: [{ ref: 1, quote: "NVIDIA'S BIGGEST ORDER" }, ok.evidence[1]] }), withSummary)
    expect(out.sources.map((s) => s.id)).toEqual([11, 12])
  })

  it('reads a combined citation like [1, 2]', () => {
    expect(check({ ...ok, bullets: ['Order news and an Asian sell-off [1, 2].', 'b', 'c'] }).sources.map((s) => s.ref)).toEqual([1, 2])
  })

  it('drops evidence that no bullet cites', () => {
    const out = check({ ...ok, bullets: ['A big order lifts the price [1].', 'b', 'c'] })
    expect(out.sources.map((s) => s.ref)).toEqual([1])
  })

  it('says "no clear news" when a bullet cites a headline without a matching quote', () => {
    expect(check({ ...ok, evidence: [ok.evidence[0], { ref: 2, quote: 'an SEC probe into Nvidia' }] })).toEqual(noNews)
    expect(check({ ...ok, evidence: [ok.evidence[0]] })).toEqual(noNews)
    expect(check({ ...ok, evidence: [ok.evidence[0], { ref: 2, quote: 'Asia' }] })).toEqual(noNews)
  })

  it('says "no clear news" when a bullet cites a number that is not in the input', () => {
    expect(check({ ...ok, bullets: ['A big order [1].', 'Something else [7].', 'c'], evidence: [...ok.evidence, { ref: 7, quote: 'large AI order' }] })).toEqual(noNews)
  })

  it('says "no clear news" when nothing is cited or the model says so', () => {
    expect(check({ ...ok, bullets: ['a', 'b', 'c'] })).toEqual(noNews)
    expect(check({ ...ok, no_clear_news: true })).toEqual(noNews)
    expect(NO_CLEAR_NEWS).toBe('No clear news, likely flow-driven.')
  })

  describe('gap direction', () => {
    const say = (first: string) => JSON.stringify({ ...ok, bullets: [first, ...ok.bullets.slice(1)] })
    const premium = 0.0187

    it('rejects a bullet that puts Base on the wrong side of the oracle price', () => {
      for (const wrong of ['NVDAc trades below its last oracle price [1].', 'The token is lower than the oracle price [1].', 'Base shows a discount to Wall Street [1].', 'News could pull NVDAc under the oracle price [1].']) {
        expect(() => checkExplanation(say(wrong), news, premium)).toThrow('explanation: wrong gap direction')
      }
      expect(() => checkExplanation(say('NVDAc sits above the last oracle price [1].'), news, -premium)).toThrow('explanation: wrong gap direction')
      expect(() => checkExplanation(say('Buyers pay a premium on Base [1].'), news, -premium)).toThrow('explanation: wrong gap direction')
    })

    it('accepts bullets on the right side, or that say nothing about the side', () => {
      expect(checkExplanation(say('NVDAc trades above its last oracle price [1].'), news, premium).noClearNews).toBe(false)
      expect(checkExplanation(say('The token is at a discount to the oracle price [1].'), news, -premium).noClearNews).toBe(false)
      expect(checkExplanation(say('Shares fell below $130 on Friday [1].'), news, premium).noClearNews).toBe(false)
    })

    it('does not fail an answer that becomes "no clear news" anyway', () => {
      const raw = { ...ok, bullets: ['NVDAc trades below its last oracle price.', 'b', 'c'], no_clear_news: true }
      expect(checkExplanation(JSON.stringify(raw), news, premium).noClearNews).toBe(true)
    })

    it('skips the check when the gap is flat or unknown', () => {
      expect(checkExplanation(say('NVDAc trades below its last oracle price [1].'), news, 0.0003).noClearNews).toBe(false)
      expect(checkExplanation(say('NVDAc trades below its last oracle price [1].'), news, null).noClearNews).toBe(false)
      expect(checkExplanation(say('NVDAc trades below its last oracle price [1].'), news).noClearNews).toBe(false)
    })
  })

  it('rejects malformed output and banned wording', () => {
    expect(() => checkExplanation('not json', news)).toThrow('explanation: not JSON')
    expect(() => check({ ...ok, bullets: ['one'] })).toThrow('explanation: malformed')
    expect(() => check({ ...ok, confidence: 'very' })).toThrow('explanation: malformed')
    expect(() => check({ ...ok, evidence: [{ ref: 1 }] })).toThrow('explanation: malformed')
    expect(() => check({ ...ok, evidence: [{ ref: 1.5, quote: 'large AI order' }] })).toThrow('explanation: malformed')
    expect(() => check({ ...ok, bullets: ['Our agent thinks so [1].', 'b', 'c'] })).toThrow('explanation: banned wording')
    expect(() => check({ ...ok, bullets: ['NVDA will double, buy now [1].', 'b', 'c'] })).toThrow('explanation: banned wording')
    expect(() => check({ ...ok, bullets: ['x'.repeat(301), 'b', 'c'] })).toThrow('explanation: malformed')
  })
})
