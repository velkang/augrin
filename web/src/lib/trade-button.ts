/**
 * The trade sheet has one primary button whose label always says what happens next (Hick's law: one choice;
 * Fitts's law: one big, full-width target at the bottom). Pure, so every state is tested.
 */
import type { TradeSide } from './types'

export type SendStep = 'confirm' | 'approve' | 'swap'

export type FlowKind = 'idle' | 'quoting' | 'quoted' | 'sending' | 'pending' | 'done' | 'error'

export interface ButtonInput {
  readonly connected: boolean
  readonly side: TradeSide
  readonly symbol: string
  readonly amount: string
  readonly amountError: string | null
  readonly flow: FlowKind
  readonly step: SendStep | null
  readonly balanceShort: boolean
}

export interface PrimaryButton {
  readonly label: string
  /** connect = open the wallet modal; trade = confirm the quote; none = disabled. */
  readonly action: 'connect' | 'trade' | 'none'
}

const STEP_LABEL: Readonly<Record<SendStep, string>> = {
  confirm: 'Confirm in your wallet…',
  approve: 'Step 1 of 2: approve in your wallet…',
  swap: 'Step 2 of 2: confirm the swap…',
}

export function primaryButton(i: ButtonInput): PrimaryButton {
  if (!i.connected) return { label: 'Connect wallet', action: 'connect' }
  if (i.flow === 'sending') return { label: STEP_LABEL[i.step ?? 'confirm'], action: 'none' }
  if (i.flow === 'pending') return { label: 'Waiting for Base…', action: 'none' }
  if (i.amount.trim() === '') return { label: 'Enter an amount', action: 'none' }
  if (i.amountError) return { label: i.amountError, action: 'none' }
  if (i.flow === 'quoting' || i.flow === 'idle') return { label: 'Getting the best price…', action: 'none' }
  if (i.flow !== 'quoted') return { label: 'Try again', action: 'none' }
  if (i.balanceShort) return { label: `Not enough ${i.side === 'buy' ? 'USDC' : i.symbol}`, action: 'none' }
  return { label: `${i.side === 'buy' ? 'Buy' : 'Sell'} ${i.symbol}`, action: 'trade' }
}
