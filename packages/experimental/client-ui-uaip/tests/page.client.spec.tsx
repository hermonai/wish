// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentActions, T } from '../src/client/face.ts'
import { AgentsPage } from '../src/client/AgentsPage.tsx'
import type { AgentsPageProps } from '../src/client/AgentsPage.tsx'
import { eventName, KNOWN_EVENTS, stateTone } from '../src/client/face.ts'
import { de, en, es, fr, ja, pt, ru, zh } from '../src/client/locales.ts'
import { MissionPanel } from '../src/client/MissionPanel.tsx'
import { live } from '../src/client/source.ts'
import type { Ability, Board, MissionState, MissionView, MissionWorkspace } from '../src/types.ts'

afterEach(cleanup)

const t = ((key: keyof typeof en, params?: Record<string, unknown>) =>
  en[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params?.[name]))) as T

const SCOPE = 'f'.repeat(64)
const MISSION: MissionView = {
  id: 'm1', ecosystem: 'hermes', state: 'awaiting_approval', objective: 'Review coverage', created: 1, deadline: 2, reason: null,
  events: [{ id: 1, type: 'mission.submitted', at: 1, surface: 'wish' }],
  notes: [{ kind: 'message', surface: 'wish', text: 'Please check the board', at: 1 }],
  approval: {
    scope: SCOPE, agent: 'hermes.review', tool: 'hermes.run', policy: 'read-only', model: 'hermon', version: '0.1.0',
    evidence: [{ source: 'fixture', text: 'All three are required.' }],
  },
  input: null, receipt: null, offline: false,
}
const CARRIED: MissionView = {
  ...MISSION,
  input: {
    title: 'Water meter', synthetic: true, subject: { id: 'evidence:1', sha256: 'e'.repeat(64) },
    claim: [{ name: 'total', value: '30' }], text: '{"schema":"maple/input-1"}',
  },
}

function show(mission: MissionView, can: readonly Ability[]): { [K in keyof AgentActions]: ReturnType<typeof vi.fn> } {
  const actions = {
    start: vi.fn(() => Promise.resolve({ ok: true, value: 'm1' })),
    decide: vi.fn(() => Promise.resolve({ ok: true, value: undefined })),
    cancel: vi.fn(() => Promise.resolve({ ok: true, value: undefined })),
  }
  const state = { value: mission, lost: false }
  const source = { getSnapshot: () => state, subscribe: () => () => {} }
  render(<MissionPanel source={source} can={can} actions={actions as AgentActions} t={t} />)
  return actions
}

describe('MissionPanel', () => {
  it('never offers a requester the decision, and says who makes it', () => {
    show(MISSION, ['start', 'cancel', 'note'])
    expect(screen.queryByText(en['decide.approve'])).toBeNull()
    expect(screen.getByText(en['decide.elsewhere'])).toBeTruthy()
    expect(screen.getByText('Please check the board')).toBeTruthy()
  })

  it('sends a reviewer’s decision for the exact scope on screen', () => {
    const actions = show(MISSION, ['approve', 'note'])
    expect(screen.getByText('All three are required.', { exact: false })).toBeTruthy()
    fireEvent.click(screen.getByText(en['decide.approve']))
    expect(actions.decide).toHaveBeenCalledWith({ ecosystem: 'hermes', missionId: 'm1', scope: SCOPE, decision: 'approve' })
    expect(screen.queryByText(en['mission.stop'])).toBeNull()
  })

  it('takes no decision on a last known state', () => {
    const actions = show({ ...MISSION, offline: true }, ['approve'])
    fireEvent.click(screen.getByText(en['decide.approve']))
    expect(actions.decide).not.toHaveBeenCalled()
  })

  it('shows a reviewer the data and the claimed result before the decision', () => {
    const actions = show(CARRIED, ['approve'])
    for (const text of ['Water meter', 'total', 'evidence:1', '{"schema":"maple/input-1"}', en['input.made_up'], en['input.effect']]) {
      expect(screen.getByText(text)).toBeTruthy()
    }
    fireEvent.click(screen.getByText(en['decide.approve']))
    expect(actions.decide).toHaveBeenCalledOnce()
  })

  it('shows a requester the same data without a decision', () => {
    show(CARRIED, ['start'])
    expect(screen.getByText('Water meter')).toBeTruthy()
    expect(screen.queryByText(en['decide.approve'])).toBeNull()
  })

  it('offers no decision on data that is not what the scope covers', () => {
    show({ ...CARRIED, input: 'untrusted' }, ['approve'])
    expect(screen.getByRole('alert').textContent).toBe(en['input.untrusted'])
    expect(screen.queryByText(en['decide.approve'])).toBeNull()
    expect(screen.queryByText(en['decide.reject'])).toBeNull()
  })

  it('tells a different result apart from no result', () => {
    show({ ...CARRIED, state: 'suspended', reason: 'result differs from claim' }, ['start'])
    expect(screen.getByText(en['reason.differs'])).toBeTruthy()
    cleanup()
    show({ ...CARRIED, state: 'suspended', reason: 'could not recalculate' }, ['start'])
    expect(screen.getByText(en['reason.failed'])).toBeTruthy()
    cleanup()
    show({ ...MISSION, state: 'suspended', reason: 'other' }, ['start'])
    expect(screen.getByText('Reason: other')).toBeTruthy()
  })

  it('shows no result for a receipt that failed its checks', () => {
    show({ ...MISSION, state: 'completed', receipt: 'untrusted' }, ['start'])
    expect(screen.getByRole('alert').textContent).toBe(en['receipt.untrusted'])
    expect(screen.queryByText(en['receipt.title'])).toBeNull()
  })
})

describe('AgentsPage', () => {
  const open = (can: readonly Ability[], agent: MissionWorkspace['agent'] = null): ReturnType<typeof vi.fn> => {
    const workspace = (ecosystem: string): Board['workspaces'][number] => ({ ecosystem, can, agent, error: null })
    const board: Board = {
      connection: 'ready', workspaces: [workspace('demeter'), workspace('hermes')],
      missions: [{ id: 'm1', ecosystem: 'hermes', state: 'awaiting_approval', created: 1 }],
    }
    const missionOf = vi.fn(() => ({ getSnapshot: () => state, subscribe: () => () => {} }))
    const state = { value: MISSION, lost: false }
    const props = { useBoard: (pick: (followed: unknown) => unknown) => pick({ value: board, lost: false }), missionOf, actions: {}, t }
    render(<AgentsPage {...props as unknown as AgentsPageProps} />)
    return missionOf
  }

  it('lists a reviewer’s waiting decisions from every agent and opens one directly', () => {
    const missionOf = open(['approve', 'note'])
    const list = screen.getByRole('list', { name: en['list.decide'] })
    fireEvent.click(within(list).getByRole('button'))
    expect(missionOf).toHaveBeenLastCalledWith('hermes', 'm1')
    expect(screen.getByText(en['decide.approve'])).toBeTruthy()
  })

  it('sends a person to the product when the agent needs its data', () => {
    const agent = { id: 'a', name: 'A', industry: 'i', version: '1', instructions: '', skills: [], workflow: [], knowledge: [], qualification: '' }
    open(['start'], { ...agent, carried: true })
    expect(screen.getByText(en['ask.product'])).toBeTruthy()
    expect(screen.queryByText(en['ask.start'])).toBeNull()
    cleanup()
    open(['start'], { ...agent, carried: false })
    expect(screen.getByText(en['ask.start'])).toBeTruthy()
  })

  it('shows a requester no decisions to make', () => {
    open(['start', 'cancel', 'note'])
    expect(screen.queryByText(en['list.decide'])).toBeNull()
  })
})

describe('copy', () => {
  it('fills the same placeholders in every language', () => {
    const slots = (text: string): string[] => [...text.matchAll(/\{\w+\}/g)].map(([slot]) => slot).sort()
    for (const dictionary of [zh, ja, es, fr, de, ru, pt]) {
      for (const [key, text] of Object.entries(en)) expect(slots(dictionary[key as keyof typeof en]), key).toEqual(slots(text))
    }
  })

  it('names known log entries and passes newer ones through', () => {
    for (const type of KNOWN_EVENTS) expect(eventName(type, t)).toBe(en[`event.${type}`])
    expect(eventName('mission.teleported', t)).toBe('mission.teleported')
  })

  it('gives every state a tone', () => {
    const states: readonly MissionState[] = [
      'awaiting_approval', 'approved', 'running', 'completed', 'suspended', 'rejected', 'cancelled', 'expired', 'stale',
    ]
    for (const state of states) expect(stateTone(state)).toBeTruthy()
  })
})

describe('live', () => {
  it('opens one stream for all readers, reopens on reset, and closes with the last', async () => {
    const signals: AbortSignal[] = []
    let reset = (): void => {}
    const source = live<number>((signal) => {
      signals.push(signal)
      return Object.assign((async function* () {
        yield signals.length
        await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }) })
      })(), { dispose: () => {} })
    }, (listener) => {
      reset = listener
      return () => {}
    })
    const leave = [source.subscribe(() => {}), source.subscribe(() => {})]
    await vi.waitFor(() => { expect(source.getSnapshot()).toEqual({ value: 1, lost: false }) })
    reset()
    await vi.waitFor(() => { expect(source.getSnapshot()).toEqual({ value: 2, lost: false }) })
    expect(signals.map(signal => signal.aborted)).toEqual([true, false])
    for (const stop of leave) stop()
    expect(signals[1]?.aborted).toBe(true)
  })

  it('reports a stream that ends by itself as lost and keeps its last value', async () => {
    const source = live<string>(() => Object.assign((async function* () { yield 'last' })(), { dispose: () => {} }), () => () => {})
    const stop = source.subscribe(() => {})
    await vi.waitFor(() => { expect(source.getSnapshot()).toEqual({ value: 'last', lost: true }) })
    stop()
  })
})
