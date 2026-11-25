import { KEEPER_ADDRESS, rpcUrlsOf, type RpcEnv } from '@augrin/chain'
import type { Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { runKeeper } from './keeper'
import { keeperWallet } from './keeper-wallet'

export interface KeeperSecrets {
  /** The keeper's hot wallet (`wrangler secret put KEEPER_PRIVATE_KEY`). Never logged. */
  readonly KEEPER_PRIVATE_KEY?: string
  readonly HYPERSYNC_TOKEN?: string
}

/** The key as 0x-prefixed hex, or an error that never contains the value. */
export function keeperKeyOf(secrets: KeeperSecrets): { readonly key: Hex | null; readonly error: string | null } {
  const raw = secrets.KEEPER_PRIVATE_KEY?.trim()
  if (!raw) return { key: null, error: null }
  const key = raw.startsWith('0x') ? raw : `0x${raw}`
  return /^0x[0-9a-fA-F]{64}$/.test(key) ? { key: key as Hex, error: null } : { key: null, error: 'KEEPER_PRIVATE_KEY is not a 32-byte hex key' }
}

/**
 * The track record counts calls by KEEPER_ADDRESS. If the key's address differs, calls would be made but never shown
 * as Augrin's: warn (only once the key has been used this tick, so idle ticks never derive it).
 */
export function addressWarning(
  key: Hex | null,
  report: { readonly commitTx: Hex | null; readonly resolveTx: Hex | null },
  expected: string | null = KEEPER_ADDRESS,
): readonly string[] {
  if (!key || (!report.commitTx && !report.resolveTx)) return []
  const address = privateKeyToAccount(key).address
  if (expected === null) return [`KEEPER_ADDRESS is not set; set it to ${address} so these calls count as Augrin's`]
  return address.toLowerCase() === expected.toLowerCase() ? [] : [`keeper key is for ${address}, not KEEPER_ADDRESS ${expected}`]
}

/** The keeper's Cron Trigger: index, commit (Sun 19:30 ET), resolve (after the open). Failures are warned, not thrown. */
export async function runKeeperScheduled(env: Env, scheduledTime: number): Promise<void> {
  const secrets = env as Env & KeeperSecrets
  const rpcUrls = rpcUrlsOf(env as Env & RpcEnv)
  const { key, error } = keeperKeyOf(secrets)
  const report = await runKeeper({
    db: env.DB,
    rpcUrls,
    hypersyncToken: secrets.HYPERSYNC_TOKEN ?? null,
    wallet: key ? keeperWallet(key, rpcUrls) : null,
    nowMs: scheduledTime,
  })
  const errors = [...(error ? [error] : []), ...addressWarning(key, report), ...report.errors]
  if (errors.length > 0) console.warn('keeper:', errors)
}
