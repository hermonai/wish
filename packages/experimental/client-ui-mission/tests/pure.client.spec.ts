import { describe, expect, it, vi } from 'vitest'
import { joinCommand, splitCommand } from '../src/client/argv.ts'
import { diffRows } from '../src/client/diff-rows.ts'
import { actorName, candidateDot, checkTone, eligibilityTone, metricText, shortId, statusTone, timeOf } from '../src/client/format.ts'
import type { T } from '../src/client/face.ts'
import { followStream } from '../src/client/source.ts'
import type { HostStream } from '../src/client/source.ts'
import type { CandidateStatus, CheckStatus, Eligibility, MissionStatus } from '../src/types.ts'

describe('splitCommand', () => {
  it('splits on whitespace and groups quoted words without expanding anything', () => {
    expect(splitCommand('  node checks/test.mjs  ')).toEqual(['node', 'checks/test.mjs'])
    expect(splitCommand('echo "a b" \'$HOME c\' d\\ e ""')).toEqual(['echo', 'a b', '$HOME c', 'd e', ''])
    expect(splitCommand('say "x\\"y"')).toEqual(['say', 'x"y'])
    expect(splitCommand('tail\\')).toEqual(['tail\\'])
    expect(splitCommand('')).toEqual([])
  })

  it('refuses an unclosed quote', () => {
    expect(splitCommand('echo "open')).toBeUndefined()
    expect(splitCommand('echo \'open')).toBeUndefined()
  })

  it('reads back what joinCommand writes', () => {
    const argv = ['node', 'a b', 'it\'s', '--flag=1', '']
    expect(joinCommand(argv)).toBe('node \'a b\' \'it\'\\\'\'s\' --flag=1 \'\'')
    expect(splitCommand(joinCommand(argv))).toEqual(argv)
  })
})

describe('diffRows', () => {
  it('numbers candidate lines and leaves removed lines unnumbered', () => {
    expect(diffRows('a\nb\nc\n', 'a\nB\nc\nd\n')).toEqual([
      { kind: 'context', line: 1, text: 'a' },
      { kind: 'removed', line: null, text: 'b' },
      { kind: 'added', line: 2, text: 'B' },
      { kind: 'context', line: 3, text: 'c' },
      { kind: 'added', line: 4, text: 'd' },
    ])
  })

  it('treats a missing side as empty', () => {
    expect(diffRows(null, 'x\n')).toEqual([{ kind: 'added', line: 1, text: 'x' }])
    expect(diffRows('x\n', null)).toEqual([{ kind: 'removed', line: null, text: 'x' }])
  })
})

describe('format', () => {
  it('maps every status to a tone or dot', () => {
    const missions: Record<MissionStatus, string> = {
      'draft': 'outline', 'planning': 'outline', 'ready': 'outline', 'running': 'info', 'verifying': 'info',
      'waiting-for-input': 'warning', 'waiting-for-approval': 'warning', 'blocked': 'warning', 'review-required': 'warning',
      'completed': 'success', 'failed': 'danger', 'cancelled': 'quiet', 'archived': 'quiet',
    }
    for (const [status, tone] of Object.entries(missions)) expect(statusTone(status as MissionStatus)).toBe(tone)
    const candidates: Record<CandidateStatus, string> = {
      creating: 'ongoing', running: 'ongoing', waiting: 'warning', failed: 'error', selected: 'done', idle: 'done',
      ready: 'idle', cancelled: 'idle', rejected: 'idle', cleaned: 'idle',
    }
    for (const [status, dot] of Object.entries(candidates)) expect(candidateDot(status as CandidateStatus)).toBe(dot)
    const verdicts: Record<Eligibility, string> = { eligible: 'success', ineligible: 'danger', inconclusive: 'warning', incomplete: 'neutral' }
    for (const [verdict, tone] of Object.entries(verdicts)) expect(eligibilityTone(verdict as Eligibility)).toBe(tone)
    const checks: Record<CheckStatus, string> = { 'passed': 'success', 'failed': 'danger', 'blocked': 'warning', 'inconclusive': 'warning', 'skipped': 'quiet', 'not-run': 'quiet' }
    for (const [check, tone] of Object.entries(checks)) expect(checkTone(check as CheckStatus)).toBe(tone)
  })

  it('names actors and shortens ids, times, and metrics', () => {
    const t: T = (key, params) => params === undefined ? key : `${key}:${JSON.stringify(params)}`
    expect(actorName({ kind: 'human', id: 'owner' }, t)).toBe('actor.human')
    expect(actorName({ kind: 'agent', id: 'cand_1' }, t)).toBe('actor.agent:{"id":"cand_1"}')
    expect(actorName({ kind: 'system', id: 'mission-service' }, t)).toBe('actor.system')
    expect(shortId('0123456789abcdef')).toBe('01234567')
    expect(shortId(null)).toBe('—')
    expect(timeOf('2026-12-19T10:00:00.000Z')).toContain('2026')
    expect(metricText(1234.567891)).toBe((1234.5679).toLocaleString(undefined, { maximumFractionDigits: 4 }))
  })
})

interface Controllable {
  open: (signal: AbortSignal) => HostStream<number>
  push: (frame: number) => void
  end: (error?: Error) => void
  opened: AbortSignal[]
  disposed: number
}

function controllable(): Controllable {
  const opened: AbortSignal[] = []
  let deliver: ((result: IteratorResult<number>) => void) | undefined
  let failure: ((error: Error) => void) | undefined
  const queue: number[] = []
  const state = { disposed: 0 }
  const stream = {
    opened,
    get disposed() { return state.disposed },
    push(frame: number) {
      if (deliver === undefined) queue.push(frame)
      else { const next = deliver; deliver = undefined; next({ value: frame, done: false }) }
    },
    end(error?: Error) {
      const next = deliver
      const fail = failure
      deliver = undefined
      failure = undefined
      if (error !== undefined) fail?.(error)
      else next?.({ value: undefined, done: true })
    },
    open(signal: AbortSignal): HostStream<number> {
      opened.push(signal)
      return {
        dispose: () => { state.disposed++ },
        [Symbol.asyncIterator]: () => ({
          next: () => new Promise<IteratorResult<number>>((resolve, reject) => {
            const queued = queue.shift()
            if (queued !== undefined) resolve({ value: queued, done: false })
            else { deliver = resolve; failure = reject }
          }),
        }),
      }
    },
  }
  return stream
}

describe('followStream', () => {
  it('opens on the first subscription, publishes frames, and closes after the last one', async () => {
    const host = controllable()
    const source = followStream(host.open, () => () => {})
    expect(source.observable.getSnapshot()).toEqual({ value: undefined, disconnected: false })
    const listener = vi.fn()
    const second = vi.fn()
    const stop = source.observable.subscribe(listener)
    const stopSecond = source.observable.subscribe(second)
    expect(host.opened).toHaveLength(1)
    host.push(1)
    await vi.waitFor(() => { expect(source.observable.getSnapshot()).toEqual({ value: 1, disconnected: false }) })
    expect(second).toHaveBeenCalled()
    stopSecond()
    stop()
    expect(host.opened[0]?.aborted).toBe(true)
    expect(host.disposed).toBe(1)
  })

  it('marks the last frame disconnected when the stream ends or fails', async () => {
    const ended = controllable()
    const first = followStream(ended.open, () => () => {})
    first.observable.subscribe(() => {})
    ended.push(7)
    await vi.waitFor(() => { expect(first.observable.getSnapshot().value).toBe(7) })
    ended.end()
    await vi.waitFor(() => { expect(first.observable.getSnapshot()).toEqual({ value: 7, disconnected: true }) })

    const failed = controllable()
    const second = followStream(failed.open, () => () => {})
    second.observable.subscribe(() => {})
    await Promise.resolve()
    failed.end(new Error('connection lost'))
    await vi.waitFor(() => { expect(second.observable.getSnapshot()).toEqual({ value: undefined, disconnected: true }) })
  })

  it('reopens after a connection reset and ignores frames of the replaced stream', async () => {
    const host = controllable()
    let reset: (() => void) | undefined
    const unsubscribeReset = vi.fn()
    const source = followStream(host.open, (listener) => { reset = listener; return unsubscribeReset })
    source.observable.subscribe(() => {})
    reset?.()
    expect(host.opened).toHaveLength(2)
    expect(host.opened[0]?.aborted).toBe(true)
    host.push(3)
    await vi.waitFor(() => { expect(source.observable.getSnapshot().value).toBe(3) })
    source.close()
    expect(unsubscribeReset).toHaveBeenCalledOnce()
    reset?.()
    expect(host.opened).toHaveLength(2)
  })
})
