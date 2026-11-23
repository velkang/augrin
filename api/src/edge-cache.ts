import { CACHE_ORIGIN } from './config'

/**
 * Read-through cache on the Cloudflare edge (Cache API). `key` should already include its time bucket, so
 * entries roll over by themselves. Values are JSON; null is never stored (a failed upstream read is retried on the
 * next request). A broken cache never breaks the request.
 */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const request = new Request(`${CACHE_ORIGIN}/${encodeURIComponent(key)}`)
  const cache = await openCache()
  const hit = await cache?.match(request).catch(() => undefined)
  if (hit) return (await hit.json()) as T
  const value = await load()
  if (value === null) return value
  const response = new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttlSeconds}` },
  })
  await cache?.put(request, response).catch(() => undefined)
  return value
}

async function openCache(): Promise<Cache | null> {
  try {
    return await caches.open('augrin')
  } catch {
    return null
  }
}

/** Start of the `seconds`-long bucket that holds `ms`, in seconds. */
export const bucketOf = (ms: number, seconds: number): number => Math.floor(ms / 1000 / seconds) * seconds
