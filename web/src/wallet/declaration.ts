/** "I am not a US person" (spec §8: required by the FAQ, alongside the API's country block). Remembered per browser. */
const KEY = 'augrin.notUsPerson'

export function readDeclaration(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function writeDeclaration(value: boolean): void {
  try {
    if (value) window.localStorage.setItem(KEY, '1')
    else window.localStorage.removeItem(KEY)
  } catch {
    // Storage blocked (private mode): the tick still holds for this page view.
  }
}
