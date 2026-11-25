import type { Context } from 'hono'
import { rpcUrlsOf } from '@augrin/chain'
import { TRADE_BLOCKED_COUNTRIES } from '../config'
import { parseTradeQuery } from './trade-params'
import { quoteTrade } from './trade-quote'

/** Header augrin-web sets from its own request.cf.country when it forwards over the service binding. */
export const COUNTRY_HEADER = 'x-augrin-country'

type TradeEnv = Env & {
  ZEROX_API_KEY?: string
  /** Workers Rate Limiting binding (wrangler.jsonc `ratelimits`); absent in tests that don't need it. */
  TRADE_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

/**
 * The viewer's country: Cloudflare's own `cf.country` when the request reached this Worker from the internet; the
 * web Worker's header only when it came over the service binding (no `cf`), so a direct caller can't override it.
 */
export function tradeCountry(request: Request): string | null {
  const cf = (request as Request & { cf?: { country?: unknown } }).cf
  if (cf) return typeof cf.country === 'string' ? cf.country : null
  return request.headers.get(COUNTRY_HEADER)
}

/** Rate-limit key: the IPv4 address, or an IPv6 /64 (one home or phone usually gets a whole /64 to rotate through). */
export function limiterKey(ip: string | undefined): string {
  if (!ip) return 'unknown'
  return ip.includes(':') ? `${ip.split(':').slice(0, 4).join(':')}::/64` : ip
}

const noStore = { 'cache-control': 'no-store' }

/** GET /api/trade/quote?ticker&side&amount&taker&declared=1: a signed-ready 0x swap, or why not. Never cached. */
export async function tradeQuoteRoute(c: Context<{ Bindings: Env }>): Promise<Response> {
  const env = c.env as TradeEnv
  const country = tradeCountry(c.req.raw)
  if (!country || TRADE_BLOCKED_COUNTRIES.includes(country.toUpperCase())) {
    const error = country?.toUpperCase() === 'US' ? "Trading isn't available in the United States" : "Trading isn't available from your location"
    return c.json({ success: false, error }, 403, noStore)
  }
  const limiter = env.TRADE_LIMITER
  if (limiter) {
    const key = limiterKey(c.req.header('cf-connecting-ip'))
    if (!(await limiter.limit({ key })).success) return c.json({ success: false, error: 'Too many quotes; wait a minute' }, 429, noStore)
  }
  if (!env.ZEROX_API_KEY) return c.json({ success: false, error: 'Trading is not set up yet' }, 503, noStore)
  const parsed = parseTradeQuery(c.req.query())
  if (!parsed.ok) return c.json({ success: false, error: parsed.error }, 400, noStore)
  const outcome = await quoteTrade({ rpcUrls: rpcUrlsOf(env), apiKey: env.ZEROX_API_KEY, request: parsed.value })
  if (!outcome.ok) return c.json({ success: false, error: outcome.error }, outcome.status, noStore)
  return c.json({ success: true, data: outcome.quote }, 200, noStore)
}
