import { getCapabilities, sendCalls, sendTransaction, waitForCallsStatus, waitForTransactionReceipt } from 'wagmi/actions'
import { base } from 'wagmi/chains'
import type { Hex } from 'viem'
import { batchWith, BUILDER_CODE_SUFFIX, swapCalls, swapGas } from '../lib/trade'
import type { TradeQuote } from '../lib/types'
import type { SendStep } from '../lib/trade-button'
import { walletConfig } from './config'

/** How long to wait for Base to include the trade before saying "submitted, still pending" (never "failed"). */
const CONFIRM_TIMEOUT_MS = 120_000

/** What was handed to the wallet: a batch id (EIP-5792) or the swap's own tx hash. */
export type Submitted = { readonly kind: 'batch'; readonly id: string } | { readonly kind: 'tx'; readonly hash: Hex }

export type Confirmed = { readonly status: 'success'; readonly hash: Hex | null } | { readonly status: 'reverted' } | { readonly status: 'pending' }

async function batchesAtomically(): Promise<boolean> {
  try {
    const caps = await getCapabilities(walletConfig, { chainId: base.id })
    const status = (caps as { atomic?: { status?: string } }).atomic?.status
    return status === 'supported' || status === 'ready'
  } catch {
    return false
  }
}

/**
 * Sends approve + swap. Base Account batches them in one confirmation (it sizes the gas itself and appends the Builder
 * Code). Every other wallet gets plain transactions: the approval is mined first, then the swap goes out with our own
 * gas limit (0x's estimate + 30%) and ends with the Builder Code. Other wallets' batches set their own, sometimes too
 * tight, gas limit (a 2026-11-26 sell ran out of gas paying out the last USDC) and drop the Builder Code inside the
 * batch. Throws only before the swap reaches the wallet.
 */
export async function submitTrade(quote: TradeQuote, connectorId: string | undefined, onStep: (step: SendStep) => void = () => undefined): Promise<Submitted> {
  const calls = swapCalls(quote)
  if (batchWith(connectorId) && (await batchesAtomically())) {
    onStep('confirm')
    const { id } = await sendCalls(walletConfig, {
      calls: calls.map((c) => ({ to: c.to, data: c.data, value: c.value })),
      chainId: base.id,
      // The wallet builds the outer batch tx; ERC-8021 attribution reads the code from its end, so ask the wallet to
      // append it there. Optional: wallets without the capability still send (the code then sits inside the batch).
      capabilities: { dataSuffix: { value: BUILDER_CODE_SUFFIX, optional: true } },
    })
    return { kind: 'batch', id }
  }
  const swap = calls[calls.length - 1]
  const sendSwap = () => sendTransaction(walletConfig, { to: swap.to, data: swap.data, value: 0n, gas: swapGas(quote), chainId: base.id })
  if (calls.length === 1) {
    onStep('confirm')
    return { kind: 'tx', hash: await sendSwap() }
  }
  const approve = calls[0]
  onStep('approve')
  const approveHash = await sendTransaction(walletConfig, { to: approve.to, data: approve.data, chainId: base.id })
  const receipt = await waitForTransactionReceipt(walletConfig, { hash: approveHash, chainId: base.id, timeout: CONFIRM_TIMEOUT_MS })
  if (receipt.status !== 'success') throw new Error('The approval reverted.')
  onStep('swap')
  return { kind: 'tx', hash: await sendSwap() }
}

/** Waits for the submitted trade. A timeout is "pending", so the sheet never invites a second trade. */
export async function confirmTrade(submitted: Submitted): Promise<Confirmed> {
  try {
    if (submitted.kind === 'tx') {
      const receipt = await waitForTransactionReceipt(walletConfig, { hash: submitted.hash, chainId: base.id, timeout: CONFIRM_TIMEOUT_MS })
      return receipt.status === 'success' ? { status: 'success', hash: submitted.hash } : { status: 'reverted' }
    }
    const result = await waitForCallsStatus(walletConfig, { id: submitted.id, timeout: CONFIRM_TIMEOUT_MS })
    if (result.status === 'success') return { status: 'success', hash: result.receipts?.at(-1)?.transactionHash ?? null }
    return result.status === 'failure' ? { status: 'reverted' } : { status: 'pending' }
  } catch {
    return { status: 'pending' }
  }
}
