// Static assets and the SPA fallback are served before this code runs; only /api/* reaches it,
// and it is forwarded to the API Worker over a service binding. The API can't see the visitor's
// country over the binding, so it is passed in a header (the API ignores it on direct requests).
type Env = { API: { fetch(request: Request): Promise<Response> } }

const COUNTRY_HEADER = 'x-augrin-country'

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const cf = (request as Request & { cf?: { country?: unknown } }).cf
    const headers = new Headers(request.headers)
    headers.delete(COUNTRY_HEADER)
    if (typeof cf?.country === 'string') headers.set(COUNTRY_HEADER, cf.country)
    return env.API.fetch(new Request(request, { headers }))
  },
}
