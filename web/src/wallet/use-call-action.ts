import { useCallback, useState } from 'react'
import { useConnection, useSwitchChain } from 'wagmi'
import { simulateContract, waitForTransactionReceipt, writeContract } from 'wagmi/actions'
import { base } from 'wagmi/chains'
import type { Address, Hex } from 'viem'
import { BUILDER_CODE_SUFFIX } from '../lib/trade'
import { CALL_LOG_ADDRESS, callLogWriteAbi, plainError } from './call-log'
import { walletConfig } from './config'

export type ActionState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'checking' }
  | { readonly kind: 'signing' }
  /** Sent; `slow` once the wait for a receipt has run out (it may still be mined: never invite a resend). */
  | { readonly kind: 'pending'; readonly hash: Hex; readonly slow?: boolean }
  | { readonly kind: 'done'; readonly hash: Hex }
  | { readonly kind: 'error'; readonly message: string }

export type CallLogWrite =
  | { readonly functionName: 'commitCall'; readonly args: readonly [string, number, Hex, number] }
  | { readonly functionName: 'resolve'; readonly args: readonly [bigint, bigint] }

/**
 * One CallLog transaction from the connected wallet: switch to Base, simulate first (a call that would revert shows
 * why, before anyone signs), send with Augrin's Builder Code, then wait for Base to include it.
 */
export function useCallAction() {
  const connection = useConnection()
  const { mutateAsync: switchChain } = useSwitchChain()
  const [state, setState] = useState<ActionState>({ kind: 'idle' })

  const run = useCallback(async (write: CallLogWrite) => {
    const account = connection.address as Address | undefined
    if (!account) return setState({ kind: 'error', message: 'Connect a wallet first.' })
    setState({ kind: 'checking' })
    try {
      if (connection.chainId !== base.id) await switchChain({ chainId: base.id })
      const { request } = await simulateContract(walletConfig, {
        account, address: CALL_LOG_ADDRESS, abi: callLogWriteAbi, chainId: base.id, ...write,
      } as Parameters<typeof simulateContract>[1])
      setState({ kind: 'signing' })
      const hash = await writeContract(walletConfig, { ...request, dataSuffix: BUILDER_CODE_SUFFIX } as Parameters<typeof writeContract>[1])
      setState({ kind: 'pending', hash })
      try {
        const receipt = await waitForTransactionReceipt(walletConfig, { hash, chainId: base.id, timeout: 120_000 })
        setState(receipt.status === 'success' ? { kind: 'done', hash } : { kind: 'error', message: 'The transaction reverted onchain.' })
      } catch {
        setState({ kind: 'pending', hash, slow: true })
      }
    } catch (error) {
      setState({ kind: 'error', message: plainError(error) })
    }
  }, [connection.address, connection.chainId, switchChain])

  const reset = useCallback(() => setState({ kind: 'idle' }), [])

  return { state, run, reset, connected: connection.status === 'connected' }
}
