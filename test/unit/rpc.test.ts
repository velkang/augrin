import { describe, expect, it, vi } from 'vitest'
import { ethCall } from '../../worker/onchain/rpc'
import { rpcResponse } from '../fixtures'

describe('ethCall', () => {
  it('posts an eth_call at latest and returns the result', async () => {
    const fetcher = vi.fn(async () => rpcResponse('0xabcd'))
    const out = await ethCall({ url: 'https://rpc.test', to: '0x0000000000000000000000000000000000000001', data: '0x1234', fetcher })
    expect(out).toBe('0xabcd')
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://rpc.test')
    expect(JSON.parse(init.body as string)).toMatchObject({
      method: 'eth_call',
      params: [{ to: '0x0000000000000000000000000000000000000001', data: '0x1234' }, 'latest'],
    })
  })

  it('throws on an HTTP error, without the URL in the message', async () => {
    const fetcher = vi.fn(async () => new Response('nope', { status: 403 }))
    await expect(ethCall({ url: 'https://secret.rpc/key', to: '0x0000000000000000000000000000000000000001', data: '0x', fetcher }))
      .rejects.toThrow(/^RPC HTTP 403$/)
  })

  it('throws on a JSON-RPC error', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: 3, message: 'execution reverted' } })))
    await expect(ethCall({ url: 'https://rpc.test', to: '0x0000000000000000000000000000000000000001', data: '0x', fetcher }))
      .rejects.toThrow(/RPC error 3: execution reverted/)
  })

  it('labels a non-JSON reply (e.g. an HTML page)', async () => {
    const fetcher = vi.fn(async () => new Response('<html>captcha</html>', { status: 200 }))
    await expect(ethCall({ url: 'https://rpc.test', to: '0x0000000000000000000000000000000000000001', data: '0x', fetcher }))
      .rejects.toThrow(/^RPC returned non-JSON$/)
  })

  it('throws when the result is not hex', async () => {
    const fetcher = vi.fn(async () => rpcResponse(42))
    await expect(ethCall({ url: 'https://rpc.test', to: '0x0000000000000000000000000000000000000001', data: '0x', fetcher }))
      .rejects.toThrow(/no hex result/)
  })
})
