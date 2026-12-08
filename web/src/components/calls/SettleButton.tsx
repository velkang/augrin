import { lazy, Suspense, useRef, useState } from 'react'

const CallSheet = lazy(() => import('../../wallet/CallSheet'))

/** Anyone can settle a call once its open has passed: this opens the wallet sheet for it (focus moves into it). */
export function SettleButton({ callId }: { readonly callId: number }) {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const close = () => {
    setOpen(false)
    requestAnimationFrame(() => opener.current?.focus())
  }
  if (!open) {
    return (
      <button ref={opener} type="button" className="share-button" onClick={() => setOpen(true)}>
        Settle it yourself
      </button>
    )
  }
  return (
    <div className="settle-sheet">
      <Suspense fallback={<span className="muted">Loading…</span>}>
        <CallSheet mode="settle" callId={callId} onClose={close} />
      </Suspense>
    </div>
  )
}
