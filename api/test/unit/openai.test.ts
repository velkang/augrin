import { describe, expect, it, vi } from 'vitest'
import fixture from '../fixtures/openai-response.json'
import { requestStructured } from '../../src/openai'
import { EXPLANATION_SCHEMA } from '../../src/explain-prompt'

const input = { apiKey: 'sk-test', baseUrl: 'https://gw.test/openai', model: 'gpt-6-luna', system: 'sys', user: 'usr', format: EXPLANATION_SCHEMA }

describe('requestStructured', () => {
  it('posts to the Responses API through the gateway and returns the output text', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(fixture)))
    const out = await requestStructured({ ...input, fetcher })
    expect(JSON.parse(out.text).sources).toEqual([1, 2])
    expect(out.usage).toEqual({ inputTokens: 612, outputTokens: 88 })
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://gw.test/openai/responses')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer sk-test')
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'gpt-6-luna',
      input: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }],
      text: { format: EXPLANATION_SCHEMA },
      max_output_tokens: 400,
    })
  })

  it('sends the AI Gateway token when the gateway is authenticated', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(fixture)))
    await requestStructured({ ...input, gatewayToken: 'cf-token', fetcher })
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>)['cf-aig-authorization']).toBe('Bearer cf-token')
    const plain = vi.fn(async () => new Response(JSON.stringify(fixture)))
    await requestStructured({ ...input, fetcher: plain })
    expect((plain.mock.calls[0] as unknown as [string, RequestInit])[1].headers).not.toHaveProperty('cf-aig-authorization')
  })

  it('reports HTTP errors, refusals and incomplete answers without the key', async () => {
    const call = (body: unknown, status = 200) => requestStructured({ ...input, apiKey: 'sk-secret', fetcher: async () => new Response(JSON.stringify(body), { status }) })
    await expect(call({ error: { message: 'bad' } }, 401)).rejects.toThrow(/^OpenAI HTTP 401: bad$/)
    await expect(call({}, 500)).rejects.toThrow(/^OpenAI HTTP 500$/)
    await expect(call({ success: false, error: [{ code: 2009, message: 'Unauthorized' }] }, 401)).rejects.toThrow(/^OpenAI HTTP 401: Unauthorized \(2009\)$/)
    await expect(call({ ...fixture, status: 'incomplete' })).rejects.toThrow('OpenAI answer incomplete')
    const refusal = { ...fixture, output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] }
    await expect(call(refusal)).rejects.toThrow('OpenAI refused')
    await expect(call({ status: 'completed', output: [] })).rejects.toThrow('OpenAI returned no text')
    await expect(requestStructured({ ...input, fetcher: async () => new Response('<html>') })).rejects.toThrow('OpenAI returned non-JSON')
  })
})
