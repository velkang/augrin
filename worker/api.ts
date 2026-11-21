import { Hono } from 'hono'
import { readHealth, readLatestSnapshots } from './snapshots/repo'

export const api = new Hono<{ Bindings: Env }>().basePath('/api')

api.get('/health', async (c) => c.json({ success: true, data: await readHealth(c.env.DB) }))

api.get('/snapshots/latest', async (c) => c.json({ success: true, data: await readLatestSnapshots(c.env.DB) }))

api.notFound((c) => c.json({ success: false, error: 'Not found' }, 404))

api.onError((error, c) => {
  console.error('API error:', error)
  return c.json({ success: false, error: 'Internal error' }, 500)
})
