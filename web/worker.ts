// Static assets and the SPA fallback are served before this code runs. Two kinds of request reach it:
// - /api/*: forwarded to the API Worker over a service binding. The API can't see the visitor's country over the
//   binding, so it is passed in a header (the API ignores it on direct requests).
// - /s/<card id>: a share link. Returns a tiny page with the card's preview tags (what X reads), then sends people on.
import { shareHtml } from './src/lib/share'
import type { CardData } from './src/lib/types'

type Env = { API: { fetch(request: Request): Promise<Response> } }

const COUNTRY_HEADER = 'x-augrin-country'
const SHARE_PATH = /^\/s\/([a-z]+-[A-Za-z0-9-]{1,40})\/?$/

function forwardApi(request: Request, env: Env): Promise<Response> {
  const cf = (request as Request & { cf?: { country?: unknown } }).cf
  const headers = new Headers(request.headers)
  headers.delete(COUNTRY_HEADER)
  if (typeof cf?.country === 'string') headers.set(COUNTRY_HEADER, cf.country)
  return env.API.fetch(new Request(request, { headers }))
}

async function sharePage(id: string, origin: string, env: Env): Promise<Response> {
  const res = await env.API.fetch(new Request(`${origin}/api/cards/${encodeURIComponent(id)}`))
  const body = (await res.json().catch(() => null)) as { success?: boolean; data?: CardData } | null
  if (!res.ok || !body?.data) return Response.redirect(`${origin}/`, 302)
  return new Response(shareHtml(body.data, origin), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=3600',
      'content-security-policy': "frame-ancestors 'none'",
      'x-content-type-options': 'nosniff',
    },
  })
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const share = SHARE_PATH.exec(url.pathname)
    if (share) return sharePage(share[1], url.origin, env)
    return forwardApi(request, env)
  },
}
