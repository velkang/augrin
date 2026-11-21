import { Hono } from 'hono'
import { readHealth, readLatestSnapshots } from './snapshots/repo'
import { API_CACHE_SECONDS } from './config/constants'
import { readRecentRuns } from './jobs/runLog'
import { readLatestGaps } from './gap/latestGaps'

export const api = new Hono<{ Bindings: Env }>().basePath('/api')

api.use(async (c, next) => {
  await next()
  if (c.res.status === 200) {
    c.header('cache-control', `public, max-age=${API_CACHE_SECONDS}`)
  }
})

api.get('/health', async (c) => c.json({ success: true, data: await readHealth(c.env.DB) }))

api.get('/snapshots/latest', async (c) => c.json({ success: true, data: await readLatestSnapshots(c.env.DB) }))

api.get('/gaps', async (c) => c.json({ success: true, data: await readLatestGaps(c.env.DB, Date.now()) }))

api.get('/runs', async (c) => c.json({ success: true, data: await readRecentRuns(c.env.DB) }))

api.notFound((c) => c.json({ success: false, error: 'Not found' }, 404))

api.onError((error, c) => {
  console.error('API error:', error)
  return c.json({ success: false, error: 'Internal error' }, 500)
})
