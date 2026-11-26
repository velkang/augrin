import { useEffect, useRef, useState } from 'react'
import type { Eligibility } from '../lib/eligibility'

interface Props {
  readonly onDone: (choice: Eligibility) => void
  readonly onClose: () => void
}

/**
 * Shown once, the first time someone taps Trade (never to people only reading prices). Two short steps with a
 * progress marker (goal-gradient); two big, plainly worded answers (Hick's law, Fitts's law).
 */
export function Onboarding({ onDone, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState<1 | 2>(1)

  useEffect(() => {
    const el = dialog.current
    if (el && !el.open) el.showModal()
    return () => el?.close()
  }, [])

  return (
    <dialog ref={dialog} className="onboard" aria-labelledby="onboard-title" onCancel={onClose}>
      <p className="onboard-step muted">Step {step} of 2</p>
      <div className="onboard-progress" aria-hidden="true">
        <span className="onboard-bar onboard-bar-on" />
        <span className={`onboard-bar${step === 2 ? ' onboard-bar-on' : ''}`} />
      </div>
      {step === 1 ? (
        <>
          <h2 id="onboard-title">Trade stocks on Base, any hour</h2>
          <ul className="onboard-points">
            <li>Buy or sell Coinbase stock tokens with USDC, nights and weekends included.</li>
            <li>You see every fee and the price impact before you confirm. Trades over 3% impact are blocked.</li>
            <li>Your wallet signs everything. Augrin never holds your funds.</li>
          </ul>
          <button type="button" className="button button-primary button-wide" onClick={() => setStep(2)} autoFocus>
            Continue
          </button>
        </>
      ) : (
        <>
          <h2 id="onboard-title">Where are you based?</h2>
          <p className="muted">Coinbase stock tokens are not offered to US persons. We ask once and remember it on this device.</p>
          <div className="onboard-choices">
            <button type="button" className="button button-primary button-wide" onClick={() => onDone('outside-us')} autoFocus>
              I'm not a US person
            </button>
            <button type="button" className="button button-wide" onClick={() => onDone('us-person')}>
              I'm a US person
            </button>
          </div>
        </>
      )}
      <button type="button" className="link-button onboard-close" onClick={onClose}>
        Not now
      </button>
    </dialog>
  )
}
