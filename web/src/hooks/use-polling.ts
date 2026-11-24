import { useEffect, useState } from 'react'
import { getJson } from '../lib/api'

export interface Polled<T> {
  readonly data: T | null
  readonly error: string | null
}

/** Fetches `path` now and every `intervalMs`; keeps the last good data while a refresh fails. */
export function usePolling<T>(path: string, intervalMs: number): Polled<T> {
  const [state, setState] = useState<Polled<T>>({ data: null, error: null })

  // A new path starts empty; a new interval keeps the data it has.
  useEffect(() => setState({ data: null, error: null }), [path])

  useEffect(() => {
    const controller = new AbortController()
    const load = () =>
      getJson<T>(path, controller.signal)
        .then((data) => setState({ data, error: null }))
        .catch((error: unknown) => {
          if (controller.signal.aborted) return
          setState((previous) => ({ ...previous, error: error instanceof Error ? error.message : 'Something went wrong' }))
        })
    load()
    const timer = setInterval(load, intervalMs)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [path, intervalMs])

  return state
}
