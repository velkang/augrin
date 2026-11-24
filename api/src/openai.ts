import { OPENAI_MAX_OUTPUT_TOKENS, OPENAI_REASONING_EFFORT, OPENAI_TIMEOUT_MS } from './config'
import type { HttpFetcher } from './news'

export interface StructuredInput {
  /** OpenAI key (Worker secret OPENAI_API_KEY). Never put in errors or logs. */
  readonly apiKey: string
  /** e.g. https://api.openai.com/v1 */
  readonly baseUrl: string
  readonly model: string
  readonly system: string
  readonly user: string
  /** A Structured Outputs `text.format` object. */
  readonly format: unknown
  readonly fetcher?: HttpFetcher
}

export interface StructuredOutput {
  readonly text: string
  readonly usage: { readonly inputTokens: number; readonly outputTokens: number }
}

interface ContentPart {
  readonly type?: string
  readonly text?: unknown
}

interface ResponsesReply {
  readonly status?: string
  readonly incomplete_details?: { readonly reason?: unknown } | null
  readonly output?: readonly { readonly type?: string; readonly content?: readonly ContentPart[] }[]
  readonly usage?: { readonly input_tokens?: number; readonly output_tokens?: number; readonly output_tokens_details?: { readonly reasoning_tokens?: number } }
}

function outputText(reply: ResponsesReply): string {
  const parts = (reply.output ?? []).filter((o) => o.type === 'message').flatMap((o) => o.content ?? [])
  if (parts.some((p) => p.type === 'refusal')) throw new Error('OpenAI refused')
  const text = parts.find((p) => p.type === 'output_text' && typeof p.text === 'string')?.text
  if (typeof text !== 'string') throw new Error('OpenAI returned no text')
  return text
}

/** OpenAI's `{error: {message, code}}` (or a proxy's `{error: [{code, message}]}`), trimmed; never contains the key. */
async function errorDetail(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null
  const raw = body && typeof body === 'object' ? body.error : null
  const first = (Array.isArray(raw) ? raw[0] : raw) as { message?: unknown; code?: unknown } | null | undefined
  if (!first || typeof first !== 'object' || typeof first.message !== 'string') return ''
  const code = typeof first.code === 'number' || typeof first.code === 'string' ? ` (${first.code})` : ''
  return `: ${first.message.replace(/\s+/g, ' ').slice(0, 200)}${code}`
}

/** One Responses API call with Structured Outputs. */
export async function requestStructured({ apiKey, baseUrl, model, system, user, format, fetcher = (u, i) => fetch(u, i) }: StructuredInput): Promise<StructuredOutput> {
  const res = await fetcher(`${baseUrl}/responses`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, input: [{ role: 'system', content: system }, { role: 'user', content: user }], text: { format }, max_output_tokens: OPENAI_MAX_OUTPUT_TOKENS, reasoning: { effort: OPENAI_REASONING_EFFORT } }),
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}${await errorDetail(res)}`)
  const reply = (await res.json().catch(() => {
    throw new Error('OpenAI returned non-JSON')
  })) as ResponsesReply
  if (reply.status !== 'completed') {
    const reason = reply.incomplete_details?.reason
    const used = reply.usage?.output_tokens_details?.reasoning_tokens === undefined ? '' : ` (${reply.usage.output_tokens ?? 0} output tokens, ${reply.usage.output_tokens_details.reasoning_tokens} reasoning)`
    throw new Error(`OpenAI answer incomplete${typeof reason === 'string' ? `: ${reason.slice(0, 60)}` : ''}${used}`)
  }
  return {
    text: outputText(reply),
    usage: { inputTokens: reply.usage?.input_tokens ?? 0, outputTokens: reply.usage?.output_tokens ?? 0 },
  }
}
