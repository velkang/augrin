import { describe, expect, it } from 'vitest'
import { rpcUrlsOf } from '../../worker/onchain/rpcUrls'
import { PUBLIC_RPC_FALLBACKS } from '../../worker/config/constants'

describe('rpcUrlsOf', () => {
  it('puts the keyed secret first, then the configured URL, then public fallbacks, without duplicates', () => {
    const urls = rpcUrlsOf({ BASE_RPC_URL_KEYED: 'https://keyed.test/abc', BASE_RPC_URL: PUBLIC_RPC_FALLBACKS[1] })
    expect(urls).toEqual(['https://keyed.test/abc', PUBLIC_RPC_FALLBACKS[1], ...PUBLIC_RPC_FALLBACKS.filter((u) => u !== PUBLIC_RPC_FALLBACKS[1])])
  })

  it('ignores a missing or blank secret', () => {
    expect(rpcUrlsOf({ BASE_RPC_URL_KEYED: '  ', BASE_RPC_URL: 'https://x.test' })[0]).toBe('https://x.test')
    expect(rpcUrlsOf({ BASE_RPC_URL: '' })).toEqual([...PUBLIC_RPC_FALLBACKS])
  })

  it('drops values that are not https URLs', () => {
    expect(rpcUrlsOf({ BASE_RPC_URL_KEYED: 'not a url', BASE_RPC_URL: 'http://plain.test' })).toEqual([...PUBLIC_RPC_FALLBACKS])
  })
})
