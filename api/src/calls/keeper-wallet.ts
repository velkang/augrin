import { CALL_LOG } from '@augrin/chain'
import { createPublicClient, createWalletClient, fallback, http, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { base } from 'viem/chains'
import { KEEPER_MAX_FEE_PER_GAS, KEEPER_MAX_GAS } from '../config'
import { callLogAbi } from './call-log-abi'
import type { Receipt } from './keeper-ledger'

export type CommitArgs = readonly [string, number, Hex, number]
export type ResolveArgs = readonly [bigint, bigint]

export interface SendOptions {
  readonly nonce: number
  /** A replacement for an unmined tx at the same nonce: fees are doubled (still under the cap). */
  readonly replace: boolean
}

export interface KeeperWallet {
  address(): Address
  /** The account's next nonce counting only mined txs ("latest"), and counting pending ones too. */
  nonces(): Promise<{ readonly mined: number; readonly pending: number }>
  canCommit(args: CommitArgs): Promise<boolean>
  canResolve(args: ResolveArgs): Promise<boolean>
  commitCalls(inputs: readonly CommitArgs[], options: SendOptions): Promise<Hex>
  resolveMany(items: readonly ResolveArgs[], options: SendOptions): Promise<Hex>
  /** Throws when the RPC can't answer (the caller then does nothing this tick). */
  receipt(hash: string): Promise<Receipt>
}

/** viem errors can quote the RPC URL (which may hold an API key) and request bodies: keep only a short, URL-free message. */
export function safeError(error: unknown): Error {
  const raw = (error as { shortMessage?: unknown })?.shortMessage ?? (error instanceof Error ? error.message : String(error))
  return new Error(String(raw).split('\n')[0].replace(/https?:\/\/\S+/g, '<rpc>').slice(0, 200))
}

const guarded = async <T>(run: () => Promise<T>): Promise<T> => {
  try {
    return await run()
  } catch (error) {
    throw safeError(error)
  }
}

const succeeds = async (run: () => Promise<unknown>): Promise<boolean> => {
  try {
    await run()
    return true
  } catch {
    return false
  }
}

function buildClients(privateKey: Hex, rpcUrls: readonly string[]) {
  const account = privateKeyToAccount(privateKey)
  const transport = fallback(rpcUrls.map((url) => http(url, { retryCount: 0 })))
  return { account, reader: createPublicClient({ chain: base, transport }), writer: createWalletClient({ account, chain: base, transport }) }
}
type Clients = ReturnType<typeof buildClients>
type Reader = Clients['reader']

/** Fees from the RPC, doubled for a replacement; refuses anything over the cap rather than overpaying. */
async function fees(reader: Reader, replace: boolean): Promise<{ maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }> {
  const estimate = await reader.estimateFeesPerGas()
  const factor = replace ? 2n : 1n
  const maxFeePerGas = estimate.maxFeePerGas * factor
  if (maxFeePerGas > KEEPER_MAX_FEE_PER_GAS) throw new Error(`fee ${maxFeePerGas} wei/gas is above the keeper's cap`)
  const priority = estimate.maxPriorityFeePerGas * factor
  return { maxFeePerGas, maxPriorityFeePerGas: priority > maxFeePerGas ? maxFeePerGas : priority }
}

/** Estimates gas, applies the caps, then signs and sends with an explicit nonce. */
async function capped(reader: Reader, { replace }: SendOptions, estimate: () => Promise<bigint>, submit: (gas: bigint, fee: Awaited<ReturnType<typeof fees>>) => Promise<Hex>): Promise<Hex> {
  const gas = await estimate()
  if (gas > KEEPER_MAX_GAS) throw new Error(`gas ${gas} is above the keeper's cap`)
  return submit((gas * 12n) / 10n, await fees(reader, replace))
}

/**
 * The keeper's signer: a hot wallet that only ever calls CallLog.commitCalls / resolveMany. The key is turned into an
 * account on first use only (idle cron ticks never touch it) and never leaves this module.
 */
export function keeperWallet(privateKey: Hex, rpcUrls: readonly string[]): KeeperWallet {
  const memo: { clients?: Clients } = {}
  const clients = (): Clients => {
    if (memo.clients) return memo.clients
    const built = buildClients(privateKey, rpcUrls)
    Object.assign(memo, { clients: built })
    return built
  }
  const contract = () => ({ address: CALL_LOG, abi: callLogAbi, account: clients().account }) as const

  return {
    address: () => clients().account.address,
    nonces: () =>
      guarded(async () => {
        const { reader, account } = clients()
        const [mined, pending] = await Promise.all([
          reader.getTransactionCount({ address: account.address, blockTag: 'latest' }),
          reader.getTransactionCount({ address: account.address, blockTag: 'pending' }),
        ])
        return { mined, pending }
      }),
    canCommit: ([ticker, direction, reasonHash, resolveAfter]) =>
      succeeds(() => clients().reader.simulateContract({ ...contract(), functionName: 'commitCall', args: [ticker, direction, reasonHash, resolveAfter] })),
    canResolve: ([callId, roundId]) => succeeds(() => clients().reader.simulateContract({ ...contract(), functionName: 'resolve', args: [callId, roundId] })),
    commitCalls: (inputs, options) =>
      guarded(() => {
        const { reader, writer } = clients()
        const args = [inputs.map(([ticker, direction, reasonHash, resolveAfter]) => ({ ticker, direction, reasonHash, resolveAfter }))] as const
        return capped(reader, options, () => reader.estimateContractGas({ ...contract(), functionName: 'commitCalls', args }), (gas, fee) =>
          writer.writeContract({ ...contract(), functionName: 'commitCalls', args, chain: base, gas, nonce: options.nonce, ...fee }))
      }),
    resolveMany: (items, options) =>
      guarded(() => {
        const { reader, writer } = clients()
        const args = [items.map(([id]) => id), items.map(([, round]) => round)] as const
        return capped(reader, options, () => reader.estimateContractGas({ ...contract(), functionName: 'resolveMany', args }), (gas, fee) =>
          writer.writeContract({ ...contract(), functionName: 'resolveMany', args, chain: base, gas, nonce: options.nonce, ...fee }))
      }),
    receipt: (hash) =>
      guarded(async () => {
        const receipt = await clients().reader.getTransactionReceipt({ hash: hash as Hex }).catch((error: unknown) => {
          if ((error as { name?: string })?.name === 'TransactionReceiptNotFoundError') return null
          throw error
        })
        if (!receipt) return 'unknown'
        return receipt.status === 'success' ? 'success' : 'reverted'
      }),
  }
}
