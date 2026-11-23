interface ApiResponse<T> {
  readonly success: boolean
  readonly data?: T
  readonly error?: string
}

/** GET an augrin-api endpoint; throws a readable message on any failure. */
export async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { headers: { accept: 'application/json' }, signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('Could not reach Augrin. Check your connection.')
  }
  const body = (await res.json().catch(() => null)) as ApiResponse<T> | null
  if (!res.ok || !body?.success || body.data === undefined) {
    throw new Error(body?.error ?? `Request failed (${res.status})`)
  }
  return body.data
}
