import { useEffect, useRef, useState } from 'react'
import { useAppKit } from '@reown/appkit/react'
import { etLabel } from '../lib/brief'
import { getJson } from '../lib/api'
import { basescanTx } from '../lib/calls'
import { DIRECTION_CODE, SITE_REASON_HASH } from './call-log'
import { useCallAction, type ActionState } from './use-call-action'
import { WalletChip } from './WalletChip'
import { WalletProviders } from './WalletProviders'

/** What the sheet tells its parent: busy (lock the inputs, keep the sheet open) or done (the call/settle is onchain). */
export type SheetPhase = 'idle' | 'busy' | 'done'

type Shared = { readonly onPhase?: (phase: SheetPhase) => void; readonly onClose?: () => void }

export type CallSheetProps = Shared &
  (
    | { readonly mode: 'make'; readonly ticker: string; readonly company: string; readonly direction: 'up' | 'down'; readonly resolveAfter: number }
    | { readonly mode: 'settle'; readonly callId: number }
  )

const BUSY: Partial<Record<ActionState['kind'], string>> = {
  checking: 'Checking with CallLog…',
  signing: 'Confirm in your wallet…',
  pending: 'Waiting for Base…',
}

/** One always-mounted live region, so screen readers hear every change. */
function Status({ state, note, doneText }: { readonly state: ActionState; readonly note: string | null; readonly doneText: string }) {
  const link = state.kind === 'done' || state.kind === 'pending' ? basescanTx(state.hash) : null
  const text =
    state.kind === 'error' ? state.message
      : state.kind === 'done' ? doneText
        : state.kind === 'pending' && state.slow ? "Sent, but Base hasn't confirmed it yet. Check Basescan before trying again."
          : note ?? ''
  return (
    <p className={state.kind === 'error' ? 'error' : 'trade-note'} role="status" aria-live="polite">
      {text} {link && (state.kind === 'done' || (state.kind === 'pending' && state.slow)) && <a href={link} target="_blank" rel="noreferrer">View on Basescan</a>}
    </p>
  )
}

function Sheet(props: CallSheetProps) {
  const { state, run, connected } = useCallAction()
  const { open } = useAppKit()
  const [note, setNote] = useState<string | null>(null)
  const [fetching, setFetching] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const busy = fetching || state.kind === 'checking' || state.kind === 'signing' || state.kind === 'pending'
  const { onPhase } = props

  useEffect(() => onPhase?.(state.kind === 'done' ? 'done' : busy ? 'busy' : 'idle'), [busy, state.kind, onPhase])
  useEffect(() => button.current?.focus(), [])

  const act = async () => {
    if (busy) return
    if (!connected) return void open({ view: 'Connect' })
    if (props.mode === 'make') {
      return run({ functionName: 'commitCall', args: [props.ticker, DIRECTION_CODE[props.direction], SITE_REASON_HASH, props.resolveAfter] })
    }
    setNote(null)
    setFetching(true)
    try {
      const { roundId } = await getJson<{ readonly roundId: string | null }>(`/api/calls/${props.callId}/settle`)
      if (!roundId) return setNote("Chainlink hasn't published a price after the open yet. Try again in a minute.")
      setFetching(false)
      return await run({ functionName: 'resolve', args: [BigInt(props.callId), BigInt(roundId)] })
    } catch (error) {
      return setNote(error instanceof Error ? error.message : 'Could not find the settling price.')
    } finally {
      setFetching(false)
    }
  }

  const label = !connected ? 'Connect wallet' : props.mode === 'make' ? `Call ${props.company} ${props.direction}` : `Settle call #${props.callId}`
  const doneText = props.mode === 'make' ? 'Your call is onchain. It shows on Calls within a few minutes.' : 'Settled. The result shows on Calls within a few minutes.'

  return (
    <div className="call-sheet">
      <div className="trade-head">
        <WalletChip />
      </div>
      {props.mode === 'make' ? (
        <p className="call-sheet-what">
          {props.company} to open <strong>{props.direction === 'up' ? 'higher' : 'lower'}</strong> on {etLabel(props.resolveAfter * 1000)} ET, against Wall Street's
          last price. Written to Base and settled from Chainlink by anyone. Free apart from gas, and it can't be edited or deleted.
        </p>
      ) : (
        <p className="call-sheet-what">Settle this call from Chainlink's first price after the open. Anyone can; you pay only the gas.</p>
      )}
      {state.kind !== 'done' && (
        <button ref={button} type="button" className="button button-primary button-wide" disabled={busy} onClick={() => void act()}>
          {(fetching ? 'Finding the settling price…' : BUSY[state.kind]) ?? label}
        </button>
      )}
      <Status state={state} note={note} doneText={doneText} />
      {props.onClose && !busy && (
        <button type="button" className="link-button" onClick={props.onClose}>
          Close
        </button>
      )}
    </div>
  )
}

/** Loaded on demand (wallet libraries), for making or settling a call. */
export default function CallSheet(props: CallSheetProps) {
  return (
    <WalletProviders>
      <Sheet {...props} />
    </WalletProviders>
  )
}
