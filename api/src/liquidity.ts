import { GECKO_POOLS_URL, GECKO_TIMEOUT_MS, HTTP_USER_AGENT } from './config'
import type { Liquidity } from './gap'

export type LiquidityFetcher = (url: string, init: RequestInit) => Promise<Response>

/** pool address (lower case) → pool liquidity ("depth") and 24 h volume, both USD. */
export type LiquidityMap = ReadonlyMap<string, Liquidity>

const toNumber = (v: unknown): number | null => {
  const n = typeof v === 'string' || typeof v === 'number' ? Number(v) : Number.NaN
  return Number.isFinite(n) && n >= 0 ? n : null
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

function entryOf(item: unknown): readonly [string, Liquidity] | null {
  const attributes = isRecord(item) && isRecord(item.attributes) ? item.attributes : null
  if (!attributes || typeof attributes.address !== 'string') return null
  const depthUsd = toNumber(attributes.reserve_in_usd)
  const volume24hUsd = toNumber(isRecord(attributes.volume_usd) ? attributes.volume_usd.h24 : null)
  if (depthUsd === null || volume24hUsd === null) return null
  return [attributes.address.toLowerCase(), { depthUsd, volume24hUsd }]
}

/** Parses GeckoTerminal's /pools/multi answer; malformed entries are skipped. */
export function parseGeckoPools(body: unknown): LiquidityMap {
  const items = isRecord(body) && Array.isArray(body.data) ? body.data : []
  return new Map(items.map(entryOf).filter((e): e is readonly [string, Liquidity] => e !== null))
}

export type LiquidityResult =
  | { readonly ok: true; readonly pools: LiquidityMap }
  | { readonly ok: false; readonly error: string }

/** One request for all pools. On failure the reason is returned (the board shows liquidity as "unknown"). */
export async function fetchLiquidity(
  pools: readonly string[],
  fetcher: LiquidityFetcher = (url, init) => fetch(url, init),
): Promise<LiquidityResult> {
  const url = GECKO_POOLS_URL + pools.map((p) => p.toLowerCase()).join(',')
  try {
    const res = await fetcher(url, { headers: { accept: 'application/json', 'user-agent': HTTP_USER_AGENT }, signal: AbortSignal.timeout(GECKO_TIMEOUT_MS) })
    if (!res.ok) return { ok: false, error: `GeckoTerminal HTTP ${res.status}` }
    const body: unknown = await res.json().catch(() => null)
    if (body === null) return { ok: false, error: 'GeckoTerminal returned non-JSON' }
    return { ok: true, pools: parseGeckoPools(body) }
  } catch (error) {
    return { ok: false, error: `GeckoTerminal unreachable: ${error instanceof Error ? error.name : 'error'}` }
  }
}
