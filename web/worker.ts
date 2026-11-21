// Static assets and the SPA fallback are served before this code runs; only /api/* reaches it,
// and it is forwarded to the API Worker over a service binding.
type Env = { API: { fetch(request: Request): Promise<Response> } }

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return env.API.fetch(request)
  },
}
