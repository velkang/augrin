import { DEXSCREENER_PAIRS_URL, GECKO_POOLS_URL, HTTP_USER_AGENT, VOLUME_TIMEOUT_MS } from './config'

export type VolumeFetcher = (url: string, init: RequestInit) => Promise<Response>

/** pool address (lower case) → 24 h volume in USD. */
export type VolumeMap = ReadonlyMap<string, number>

export type VolumeResult =
  | { readonly ok: true; readonly source: 'dexscreener' | 'geckoterminal'; readonly volumes: VolumeMap }
  | { readonly ok: false; readonly error: string }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

const toAmount = (v: unknown): number | null => {
  const n = typeof v === 'string' || typeof v === 'number' ? Number(v) : Number.NaN
  return Number.isFinite(n) && n >= 0 ? n : null
}

function toMap(entries: readonly (readonly [unknown, unknown])[]): VolumeMap {
  const valid = entries
    .map(([address, volume]) => [address, toAmount(volume)] as const)
    .filter((e): e is readonly [string, number] => typeof e[0] === 'string' && e[1] !== null)
  return new Map(valid.map(([address, volume]) => [address.toLowerCase(), volume]))
}

/** DexScreener /latest/dex/pairs: { pairs: [{ pairAddress, volume: { h24 } }] }. */
export function parseDexScreener(body: unknown): VolumeMap {
  const pairs = isRecord(body) && Array.isArray(body.pairs) ? body.pairs.filter(isRecord) : []
  return toMap(pairs.map((p) => [p.pairAddress, isRecord(p.volume) ? p.volume.h24 : null]))
}

/** GeckoTerminal /pools/multi: { data: [{ attributes: { address, volume_usd: { h24 } } }] }. */
export function parseGecko(body: unknown): VolumeMap {
  const items = isRecord(body) && Array.isArray(body.data) ? body.data.filter(isRecord) : []
  const attributes = items.map((i) => i.attributes).filter(isRecord)
  return toMap(attributes.map((a) => [a.address, isRecord(a.volume_usd) ? a.volume_usd.h24 : null]))
}

type Attempt = { readonly volumes: VolumeMap } | { readonly error: string }

async function attempt(name: string, url: string, parse: (body: unknown) => VolumeMap, fetcher: VolumeFetcher): Promise<Attempt> {
  try {
    const res = await fetcher(url, {
      headers: { accept: 'application/json', 'user-agent': HTTP_USER_AGENT },
      signal: AbortSignal.timeout(VOLUME_TIMEOUT_MS),
    })
    if (!res.ok) return { error: `${name} HTTP ${res.status}` }
    const volumes = parse(await res.json().catch(() => null))
    return volumes.size > 0 ? { volumes } : { error: `${name} returned no volumes` }
  } catch (error) {
    return { error: `${name} unreachable: ${error instanceof Error ? error.name : 'error'}` }
  }
}

/** One request for all pools to DexScreener, then GeckoTerminal if that fails. */
export async function fetchVolumes(pools: readonly string[], fetcher: VolumeFetcher = (url, init) => fetch(url, init)): Promise<VolumeResult> {
  const list = pools.map((p) => p.toLowerCase()).join(',')
  const dex = await attempt('DexScreener', DEXSCREENER_PAIRS_URL + list, parseDexScreener, fetcher)
  if ('volumes' in dex) return { ok: true, source: 'dexscreener', volumes: dex.volumes }
  const gecko = await attempt('GeckoTerminal', GECKO_POOLS_URL + list, parseGecko, fetcher)
  if ('volumes' in gecko) return { ok: true, source: 'geckoterminal', volumes: gecko.volumes }
  return { ok: false, error: `${dex.error}; ${gecko.error}` }
}
