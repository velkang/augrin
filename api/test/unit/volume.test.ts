import { describe, expect, it } from 'vitest'
import { fetchVolumes, parseDexScreener, parseGecko } from '../../src/volume'

const dexBody = {
  pairs: [
    { pairAddress: '0xAAA', volume: { h24: 25_201_573.74 }, liquidity: { usd: 1_766_285 } },
    { pairAddress: '0xbbb', volume: { h24: '6441453.41' } },
  ],
}
const geckoBody = {
  data: [{ attributes: { address: '0xaaa', volume_usd: { h24: '24657812.71' } } }, { attributes: { address: '0xbbb', volume_usd: { h24: '6378698' } } }],
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('parsers', () => {
  it('read 24 h volume per pool (lower-case address)', () => {
    expect(parseDexScreener(dexBody)).toEqual(new Map([['0xaaa', 25_201_573.74], ['0xbbb', 6_441_453.41]]))
    expect(parseGecko(geckoBody)).toEqual(new Map([['0xaaa', 24_657_812.71], ['0xbbb', 6_378_698]]))
  })

  it('skip malformed entries', () => {
    expect(parseDexScreener({ pairs: [{ pairAddress: '0xc', volume: { h24: 'x' } }, { volume: { h24: 1 } }, null, { pairAddress: '0xd', volume: { h24: -1 } }] }).size).toBe(0)
    expect(parseDexScreener({ pairs: null }).size).toBe(0)
    expect(parseGecko({ data: [{ attributes: { address: '0xe' } }, 'x'] }).size).toBe(0)
    expect(parseGecko(null).size).toBe(0)
  })
})

describe('fetchVolumes', () => {
  it('asks DexScreener for all pools in one request', async () => {
    const urls: string[] = []
    const result = await fetchVolumes(['0xAAA', '0xbbb'], async (url) => {
      urls.push(url)
      return json(dexBody)
    })
    expect(urls).toEqual(['https://api.dexscreener.com/latest/dex/pairs/base/0xaaa,0xbbb'])
    expect(result).toEqual({ ok: true, source: 'dexscreener', volumes: new Map([['0xaaa', 25_201_573.74], ['0xbbb', 6_441_453.41]]) })
  })

  it('falls back to GeckoTerminal when DexScreener fails or returns nothing', async () => {
    const viaGecko = async (url: string) => (url.includes('dexscreener') ? json({ error: 'busy' }, 429) : json(geckoBody))
    expect(await fetchVolumes(['0xaaa'], viaGecko)).toMatchObject({ ok: true, source: 'geckoterminal' })
    const empty = async (url: string) => (url.includes('dexscreener') ? json({ pairs: [] }) : json(geckoBody))
    expect(await fetchVolumes(['0xaaa'], empty)).toMatchObject({ ok: true, source: 'geckoterminal' })
  })

  it('reports both failures', async () => {
    const down = async (url: string) => {
      if (url.includes('dexscreener')) throw new TypeError('offline')
      return new Response('<html>', { status: 200 })
    }
    expect(await fetchVolumes(['0xaaa'], down)).toEqual({
      ok: false,
      error: 'DexScreener unreachable: TypeError; GeckoTerminal returned no volumes',
    })
    expect(await fetchVolumes(['0xaaa'], async () => json({}, 429))).toEqual({
      ok: false,
      error: 'DexScreener HTTP 429; GeckoTerminal HTTP 429',
    })
  })
})
