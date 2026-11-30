const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Runs `task`, and after each failure waits the next delay and tries again: one try, plus one per delay. An error
 * `isFinal` says can't be fixed by waiting is thrown at once.
 */
export async function withRetry<T>(
  task: () => Promise<T>,
  delaysMs: readonly number[],
  wait: (ms: number) => Promise<void> = sleep,
  isFinal: (error: unknown) => boolean = () => false,
): Promise<T> {
  try {
    return await task()
  } catch (error) {
    const [next, ...rest] = delaysMs
    if (next === undefined || isFinal(error)) throw error
    await wait(next)
    return withRetry(task, rest, wait, isFinal)
  }
}
