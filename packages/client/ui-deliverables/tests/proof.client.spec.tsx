// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ConversationNodeContext } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { changesSummaryUrl, type ChangesSummary } from '../src/changes.ts'
import { en } from '../src/client/locales.ts'
import { isCheckCommand, proofDefinition, proofGaps, type ProofData } from '../src/client/proof-definition.ts'
import { ProofSection, type ProofSectionProps } from '../src/client/ProofSection.tsx'

afterEach(cleanup)

const SID = 'session' as SessionId
type Row = readonly [type: string, data: Readonly<Record<string, unknown>>]

/** Drive the definition as the engine does and return what it publishes. */
function facts(...rows: readonly Row[]): ProofData {
  let state: unknown
  let turn: ReturnType<NonNullable<typeof proofDefinition.buildLocationData>> = null
  for (const [index, [type, data]] of [['turn/start', { turn: 1 }] as Row, ...rows].entries()) {
    const event = { type, seq: index + 1, time: index + 1, data, ...type === 'tool/result' ? { surfaceOp: 'append' } : {} } as never
    const match = proofDefinition.match(event)
    if (match === null) continue
    // This fixture drives a single definition without the location index.
    const location = { kind: 'unresolved' } as const
    const context = { state } as ConversationNodeContext<never> & { readonly state: never }
    if (state === undefined) {
      if (match.role !== 'start') throw new Error('proof fixture requires a start event')
      state = proofDefinition.start(context, { event, role: match.role, location }, { previous: () => undefined })
    } else {
      state = proofDefinition.update(context, { event, role: match.role, location })
    }
    turn = proofDefinition.buildLocationData?.({ state } as ConversationNodeContext<never>, 'turn', turn) ?? null
  }
  if (turn?.kind !== 'turn' || turn.key !== 'proof') throw new Error('no proof published')
  return turn.value
}

const call = (callId: string, name: string, args: object): Row =>
  ['tool/call', { turn: 1, callId, name, arguments: JSON.stringify(args) }]
const result = (callId: string, text = 'ok', isError = false): Row =>
  ['tool/result', { turn: 1, message: { source: { callId }, content: [{ type: 'text', text }], isError } }]

describe('proofDefinition', () => {
  it('takes a check result from its recorded exit status', () => {
    const data = facts(
      call('a', 'bash', { command: 'pnpm test', description: 'Run the tests' }), result('a', 'fine'),
      call('b', 'bash', { command: 'cargo test' }), result('b', 'broken\n[exit code: 101]'),
      call('c', 'bash', { command: 'pnpm test | tail -3' }), result('c', 'fine'),
      call('d', 'bash', { command: 'pnpm lint' }),
    )
    expect(data.checks.map(({ label, result: outcome }) => [label, outcome])).toEqual([
      ['Run the tests', 'passed'], ['cargo test', 'failed'], ['pnpm test | tail -3', 'unread'], ['pnpm lint', 'running'],
    ])
  })

  it('records only writes that succeeded', () => {
    const data = facts(
      call('a', 'write', { file_path: '/w/a.md', content: 'a' }), result('a'),
      call('b', 'write', { file_path: '/w/b.md', content: 'b' }), result('b', 'denied', true),
    )
    expect(data.written).toEqual(['/w/a.md'])
  })

  it('pairs a decision with its request and names the step it was about', () => {
    const data = facts(
      call('a', 'bash', { command: 'touch /x', description: 'Install packages' }),
      ['approval/asked', { id: 'q1', toolName: 'bash', callId: 'a', reason: 'escalate' }],
      ['approval/asked', { id: 'q2', toolName: 'write' }],
      ['approval/decided', { id: 'q1', outcome: 'allowed-once' }],
    )
    expect(data.decisions).toMatchObject([
      { id: 'q1', label: 'Install packages', outcome: 'allowed-once' }, { id: 'q2', label: 'write' },
    ])
    expect(data.decisions[1]?.outcome).toBeUndefined()
  })
})

it.each([
  ['npm test', true], ['cd app && pnpm run lint', true], ['go vet ./...', true], ['npx vitest run', true],
  ['echo testing', false], ['cat latest.txt', false], ['git log', false],
])('recognizes %s as a check: %s', (command, expected) => { expect(isCheckCommand(command)).toBe(expected) })

describe('proofGaps', () => {
  it('always leaves the meaning open, and names files changed after the last check', () => {
    expect(proofGaps(facts(), false)).toEqual(['meaning'])
    const data = facts(
      call('a', 'bash', { command: 'npm test' }), result('a'),
      ['workspace/changes', { turn: 1 }],
      call('b', 'write', { file_path: '/w/a.md', content: 'a' }), result('b'),
    )
    expect(proofGaps(data, true)).toEqual(['changedAfter', 'meaning'])
  })

  it('says when changes have no check, and when a command left no change record', () => {
    const data = facts(call('a', 'bash', { command: 'sed -i s/a/b/ x' }), result('a'))
    expect(proofGaps(data, true)).toEqual(['noCheck', 'untracked', 'meaning'])
  })
})

describe('ProofSection', () => {
  function show(data: ProofData | undefined, summary?: ChangesSummary) {
    const source = { getSnapshot: () => data, subscribe: () => () => {} }
    const chat = { timeline: { turnOrder: [1], turns: new Map([[1, { data: { source: () => source } }]]) } }
    const openChangesReview = vi.fn()
    const loadChangesSummary = vi.fn(() => Promise.resolve())
    const seq = data?.changes[0]?.seq ?? 0
    const view = render(<ProofSection {...{
      sessionId: SID, dismissOverlay: vi.fn(), t: makeTranslate(en), openChangesReview, loadChangesSummary,
      useChat: (select: (value: unknown) => unknown) => select(chat),
      useChangesSummary: (select: (value: unknown) => unknown) => select({ [changesSummaryUrl(SID, seq)]: summary }),
    } as never as ProofSectionProps} />)
    return { view, openChangesReview, loadChangesSummary }
  }

  it('renders nothing for a plain question', () => {
    expect(show(facts()).view.container.childElementCount).toBe(0)
    expect(show(undefined).view.container.childElementCount).toBe(0)
  })

  it('opens the review of a changed file and shows a failed check', () => {
    const data = facts(
      ['workspace/changes', { turn: 1 }], call('a', 'bash', { command: 'npm test' }), result('a', '[exit code: 1]'),
    )
    const { openChangesReview, loadChangesSummary } = show(data, {
      turn: 1, cwd: '/w', total: 1, added: 4, deleted: 1,
      files: [{ path: 'docs/en.md', display: 'docs/en.md', added: 4, deleted: 1 }],
    })
    expect(loadChangesSummary).toHaveBeenCalledWith(SID, 2)
    fireEvent.click(screen.getByRole('button', { name: /docs\/en\.md/ }))
    expect(openChangesReview).toHaveBeenCalledWith({ sessionId: SID, seq: 2, turn: 1 }, 0)
    expect(screen.getByText('+4')).toBeTruthy()
    expect(screen.getByText('Failed')).toBeTruthy()
    expect(screen.getByText('The last check failed.')).toBeTruthy()
  })
})
