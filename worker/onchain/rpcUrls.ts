import { PUBLIC_RPC_FALLBACKS } from '../config/constants'

export interface RpcEnv {
  /** Optional secret (`wrangler secret put BASE_RPC_URL_KEYED`), e.g. an Alchemy URL with a key. */
  readonly BASE_RPC_URL_KEYED?: string
  readonly BASE_RPC_URL?: string
}

const isHttpsUrl = (value: string): boolean => {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

/** Ordered, de-duplicated list of RPC URLs to try. */
export function rpcUrlsOf(env: RpcEnv): readonly string[] {
  const candidates = [env.BASE_RPC_URL_KEYED, env.BASE_RPC_URL, ...PUBLIC_RPC_FALLBACKS]
    .map((u) => (u ?? '').trim())
    .filter(isHttpsUrl)
  return [...new Set(candidates)]
}
