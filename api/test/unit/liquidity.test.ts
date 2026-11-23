import { describe, expect, it } from 'vitest'
import { fetchLiquidity, parseGeckoPools } from '../../src/liquidity'

const pool = (address: string, reserve: string, volume: string) => ({
  id: `base_${address}`,
  attributes: { address, reserve_in_usd: reserve, volume_usd: { h24: volume } },
})

const geckoBody = { data: [pool('0xaaa', '1784262.8189', '24657812.71'), pool('0xBBB', '383496.61', '6378698.02')] }

describe('parseGeckoPools', () => {
  it('maps pool address (lower case) to depth and 24 h volume', () => {
    const map = parseGeckoPools(geckoBody)
    expect(map.get('0xaaa')).toEqual({ depthUsd: 1784262.8189, volume24hUsd: 24657812.71 })
    expect(map.get('0xbbb')).toEqual({ depthUsd: 383496.61, volume24hUsd: 6378698.02 })
  })

  it('skips malformed entries and tolerates a malformed body', () => {
    const body = { data: [pool('0xccc', 'abc', '1'), { attributes: { address: '0xddd' } }, null, pool('0xeee', '10', '20')] }
    const map = parseGeckoPools(body)
    expect([...map.keys()]).toEqual(['0xeee'])
    expect(parseGeckoPools(null).size).toBe(0)
    expect(parseGeckoPools({ data: 'nope' }).size).toBe(0)
  })
})

describe('fetchLiquidity', () => {
  it('asks GeckoTerminal for all pools in one request', async () => {
    const urls: string[] = []
    const fetcher = async (url: string) => {
      urls.push(url)
      return new Response(JSON.stringify(geckoBody))
    }
    const map = await fetchLiquidity(['0xAAA', '0xbbb'], fetcher)
    expect(urls).toEqual(['https://api.geckoterminal.com/api/v2/networks/base/pools/multi/0xaaa,0xbbb'])
    expect(map?.size).toBe(2)
  })

  it('returns null on an HTTP error or a network failure', async () => {
    expect(await fetchLiquidity(['0xaaa'], async () => new Response('slow down', { status: 429 }))).toBeNull()
    expect(await fetchLiquidity(['0xaaa'], async () => { throw new Error('offline') })).toBeNull()
    expect(await fetchLiquidity(['0xaaa'], async () => new Response('<html>'))).toBeNull()
  })
})
