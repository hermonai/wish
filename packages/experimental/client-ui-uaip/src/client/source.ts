/** Host streams as observable values that live only while something reads them. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'

/** The latest frame, or `undefined` before the first; `lost` once the Host stream ended. */
export interface Live<F> {
  readonly value: F | undefined
  readonly lost: boolean
}

/** Opens a Host stream for the lifetime of a signal. */
export type Opener<F> = (signal: AbortSignal) => AsyncIterable<F> & { readonly dispose: () => void }

/**
 * Share one Host stream among its readers and reopen it after a connection reset.
 * @param open - opens the stream.
 * @param onReset - subscribes to connection resets.
 * @returns the observable.
 */
export function live<F>(open: Opener<F>, onReset: (listener: () => void) => () => void): HostObservable<Live<F>> {
  const readers = new Set<() => void>()
  let current: Live<F> = { value: undefined, lost: false }
  let stop = (): void => {}
  const show = (next: Live<F>): void => {
    current = next
    for (const reader of [...readers]) reader()
  }
  const run = async (signal: AbortSignal): Promise<void> => {
    const stream = open(signal)
    signal.addEventListener('abort', () => { stream.dispose() }, { once: true })
    try {
      for await (const value of stream) {
        if (signal.aborted) return
        show({ value, lost: false })
      }
    } catch (error) {
      void error // Reported below as a lost stream, unless the reader left.
    }
    if (!signal.aborted) show({ ...current, lost: true })
  }
  const begin = (): void => {
    const controller = new AbortController()
    stop = () => { controller.abort() }
    void run(controller.signal)
  }
  let forget = (): void => {}
  return {
    getSnapshot: () => current,
    subscribe(reader) {
      readers.add(reader)
      if (readers.size === 1) {
        begin()
        forget = onReset(() => {
          stop()
          begin()
        })
      }
      return () => {
        if (!readers.delete(reader) || readers.size > 0) return
        forget()
        stop()
      }
    },
  }
}
