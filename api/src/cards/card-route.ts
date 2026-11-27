import type { Context } from 'hono'
import { SITE_URL } from '../config'
import { limiterKey } from '../trade/trade-route'
import { cardFor } from './card-data'
import { isCardId, parseCardRequest } from './card-id'
import { screenshotCard } from './card-render'

type CardEnv = Env & {
  CARDS?: R2Bucket
  BROWSER?: Fetcher
  CARD_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

const jsonKey = (id: string) => `cards/${id}.json`
const pngKey = (id: string) => `cards/${id}.png`
/** A card never changes once made (its moment is frozen), so it can be cached for a long time. */
const IMMUTABLE = { 'cache-control': 'public, max-age=86400, immutable' }
const NO_STORE = { 'cache-control': 'no-store' }

/** Draws the card with Browser Run and stores the image; one render per card. */
async function renderAndStore(env: CardEnv & { CARDS: R2Bucket; BROWSER: Fetcher }, id: string): Promise<Uint8Array> {
  const image = await screenshotCard(env.BROWSER, id)
  await env.CARDS.put(pngKey(id), image, { httpMetadata: { contentType: 'image/png' } })
  return image
}

/** Start the first render while the person is still choosing where to post, so X's crawler finds the image stored. */
function prerender(c: Context<{ Bindings: Env }>, env: CardEnv, id: string): void {
  const { CARDS, BROWSER } = env
  if (!CARDS || !BROWSER) return
  const work = renderAndStore({ ...env, CARDS, BROWSER }, id).catch((error: unknown) =>
    console.error('card prerender failed:', error instanceof Error ? error.message : 'unknown'),
  )
  try {
    c.executionCtx.waitUntil(work)
  } catch {
    // No execution context (tests): the render still runs, unawaited.
  }
}

const links = (id: string) => ({ id, shareUrl: `${SITE_URL}/s/${id}`, imageUrl: `${SITE_URL}/api/cards/${id}.png` })

/** POST /api/cards {kind, ticker?, callId?}: the card for this moment (made once per 15 minutes), and its links. */
export async function createCardRoute(c: Context<{ Bindings: Env }>): Promise<Response> {
  const env = c.env as CardEnv
  if (!env.CARDS) return c.json({ success: false, error: 'Share cards are not set up' }, 503, NO_STORE)
  const parsed = parseCardRequest(await c.req.json().catch(() => null))
  if (!parsed.ok) return c.json({ success: false, error: parsed.error }, 400, NO_STORE)
  if (env.CARD_LIMITER && !(await env.CARD_LIMITER.limit({ key: limiterKey(c.req.header('cf-connecting-ip')) })).success) {
    return c.json({ success: false, error: 'Too many cards; wait a minute' }, 429, NO_STORE)
  }
  const built = await cardFor(env.DB, parsed.value, Date.now())
  if (!built.ok) return c.json({ success: false, error: built.error }, built.status, NO_STORE)
  if (!(await env.CARDS.head(jsonKey(built.id)))) {
    await env.CARDS.put(jsonKey(built.id), JSON.stringify(built.build()), { httpMetadata: { contentType: 'application/json' } })
    prerender(c, env, built.id)
  }
  return c.json({ success: true, data: links(built.id) }, 200, NO_STORE)
}

/** GET /api/cards/<id> (the frozen data) or /api/cards/<id>.png (the image, rendered on first request). */
export async function getCardRoute(c: Context<{ Bindings: Env }>): Promise<Response> {
  const env = c.env as CardEnv
  const name = c.req.param('name') ?? ''
  const png = name.endsWith('.png')
  const id = png ? name.slice(0, -4) : name
  if (!isCardId(id) || !env.CARDS) return c.json({ success: false, error: 'No such card' }, 404)
  if (!png) {
    const data = await env.CARDS.get(jsonKey(id))
    return data ? c.json({ success: true, data: await data.json() }, 200, IMMUTABLE) : c.json({ success: false, error: 'No such card' }, 404)
  }
  const stored = await env.CARDS.get(pngKey(id))
  if (stored) return new Response(stored.body, { headers: { 'content-type': 'image/png', ...IMMUTABLE } })
  if (!(await env.CARDS.head(jsonKey(id)))) return c.json({ success: false, error: 'No such card' }, 404)
  if (!env.BROWSER) return c.json({ success: false, error: 'Card images are not set up' }, 503, NO_STORE)
  try {
    const image = await renderAndStore({ ...env, CARDS: env.CARDS, BROWSER: env.BROWSER }, id)
    return new Response(image, { headers: { 'content-type': 'image/png', ...IMMUTABLE } })
  } catch (error) {
    console.error('card render failed:', error instanceof Error ? error.message : 'unknown')
    return c.json({ success: false, error: 'Could not draw this card right now' }, 503, NO_STORE)
  }
}
