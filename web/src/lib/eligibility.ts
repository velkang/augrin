/**
 * Trading eligibility, asked once in onboarding (spec §8: Coinbase stock tokens are not offered to US persons; the API
 * also blocks US visitors by country). Remembered per browser; changeable from the trade card.
 */
export type Eligibility = 'outside-us' | 'us-person'

const KEY = 'augrin.eligibility'

const isEligibility = (v: unknown): v is Eligibility => v === 'outside-us' || v === 'us-person'

/** null = not asked yet (or storage blocked). */
export function readEligibility(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Eligibility | null {
  try {
    const value = storage?.getItem(KEY)
    return isEligibility(value) ? value : null
  } catch {
    return null
  }
}

export function writeEligibility(value: Eligibility | null, storage: Pick<Storage, 'setItem' | 'removeItem'> | null = safeStorage()): void {
  try {
    if (value) storage?.setItem(KEY, value)
    else storage?.removeItem(KEY)
  } catch {
    // Storage blocked (private mode): the choice still holds for this page view.
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}
