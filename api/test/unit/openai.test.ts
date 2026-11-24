import { describe, expect, it, vi } from 'vitest'
import fixture from '../fixtures/openai-response.json'
import { requestStructured } from '../../src/openai'
import { EXPLANATION_SCHEMA } from '../../src/explain-prompt'

const input = { apiKey: 'sk-test', baseUrl: 'https://api.openai.test/v1', model: 'gpt-6-luna', system: 'sys', user: 'usr', format: EXPLANATION_SCHEMA }

describe('requestStructured', () => {
  it('posts to the Responses API and returns the output text', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(fixture)))
    const out = await requestStructured({ ...input, fetcher })
    expect(JSON.parse(out.text).evidence.map((e: { ref: number }) => e.ref)).toEqual([1, 2])
    expect(out.usage).toEqual({ inputTokens: 612, outputTokens: 88 })
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.openai.test/v1/responses')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer sk-test')
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'gpt-6-luna',
      input: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }],
      text: { format: EXPLANATION_SCHEMA },
      max_output_tokens: 800,
      reasoning: { effort: 'low' },
    })
  })

  it('sends only the OpenAI key, no gateway header', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(fixture)))
    await requestStructured({ ...input, fetcher })
    const headers = (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>
    expect(Object.keys(headers).sort()).toEqual(['authorization', 'content-type'])
  })

  it('reports HTTP errors, refusals and incomplete answers without the key', async () => {
    const call = (body: unknown, status = 200) => requestStructured({ ...input, apiKey: 'sk-secret', fetcher: async () => new Response(JSON.stringify(body), { status }) })
    await expect(call({ error: { message: 'bad' } }, 401)).rejects.toThrow(/^OpenAI HTTP 401: bad$/)
    await expect(call({}, 500)).rejects.toThrow(/^OpenAI HTTP 500$/)
    await expect(call({ error: { message: 'rate limited', code: 'rate_limit_exceeded' } }, 429)).rejects.toThrow(/^OpenAI HTTP 429: rate limited \(rate_limit_exceeded\)$/)
    await expect(call({ ...fixture, status: 'incomplete' })).rejects.toThrow('OpenAI answer incomplete')
    await expect(call({ ...fixture, status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } })).rejects.toThrow(/^OpenAI answer incomplete: max_output_tokens$/)
    await expect(call({ ...fixture, status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, usage: { input_tokens: 9, output_tokens: 400, output_tokens_details: { reasoning_tokens: 380 } } })).rejects.toThrow(/^OpenAI answer incomplete: max_output_tokens \(400 output tokens, 380 reasoning\)$/)
    const refusal = { ...fixture, output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] }
    await expect(call(refusal)).rejects.toThrow('OpenAI refused')
    await expect(call({ status: 'completed', output: [] })).rejects.toThrow('OpenAI returned no text')
    await expect(requestStructured({ ...input, fetcher: async () => new Response('<html>') })).rejects.toThrow('OpenAI returned non-JSON')
  })
})
