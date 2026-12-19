/** Stream-backed observable values of the Missions page. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'

/** A Host stream the Remote returns. */
export interface HostStream<F> extends AsyncIterable<F> {
  /** Close the stream. */
  dispose: () => void
}

/** The latest frame of a stream and whether the stream ended while it was still read. */
export interface Followed<F> {
  /** `undefined` until the first frame arrives. */
  readonly value: F | undefined
  /** The stream ended or failed; `value` is the last frame it delivered. */
  readonly disconnected: boolean
}

/** A followed stream: observable while subscribed, reopened after a connection reset. */
export interface FollowedSource<F> {
  readonly observable: HostObservable<Followed<F>>
  /** Close the stream and drop every listener. */
  readonly close: () => void
}

/**
 * Follow a Host stream while anything subscribes to it. The stream opens on
 * the first subscription, closes after the last one, and reopens when the
 * connection resets.
 * @param open - opens the stream.
 * @param onReset - subscribes to connection resets; returns the unsubscribe function.
 * @returns the source.
 */
export function followStream<F>(
  open: (signal: AbortSignal) => HostStream<F>,
  onReset: (listener: () => void) => () => void,
): FollowedSource<F> {
  let current: Followed<F> = { value: undefined, disconnected: false }
  const listeners = new Set<() => void>()
  let active: { readonly controller: AbortController; readonly stream: HostStream<F> } | undefined
  let stopReset: (() => void) | undefined
  const emit = (next: Followed<F>): void => {
    current = next
    for (const listener of [...listeners]) listener()
  }
  const halt = (): void => {
    const running = active
    active = undefined
    running?.controller.abort()
    running?.stream.dispose()
  }
  const begin = (): void => {
    const controller = new AbortController()
    const opened = { controller, stream: open(controller.signal) }
    active = opened
    void (async () => {
      try {
        for await (const frame of opened.stream) {
          if (active !== opened) return
          emit({ value: frame, disconnected: false })
        }
      } catch (error) {
        void error // The disconnection below reports a failed stream.
      }
      if (active !== opened) return
      active = undefined
      emit({ ...current, disconnected: true })
    })()
  }
  const close = (): void => {
    listeners.clear()
    stopReset?.()
    stopReset = undefined
    halt()
  }
  return {
    observable: {
      getSnapshot: () => current,
      subscribe(listener) {
        listeners.add(listener)
        if (listeners.size === 1) {
          stopReset = onReset(() => {
            halt()
            if (listeners.size > 0) begin()
          })
          begin()
        }
        return () => {
          listeners.delete(listener)
          if (listeners.size === 0) close()
        }
      },
    },
    close,
  }
}
