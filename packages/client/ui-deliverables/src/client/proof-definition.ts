/**
 * What a Session's record shows about its work: changed files, the test and build commands that ran, and the decisions
 * on approval requests. Every fact comes from durable events, never from the model's prose.
 */
import { isAppendSurfaceEvent } from '@deepseek-ai/dsh-session/types'
import type { ConversationNodeDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: the `approval/*` Session events.
import type { ApprovalOutcome } from '@deepseek-ai/dsh-user-approval/types'
import { isChangesEvent } from '../changes.ts'
import { mutationPath, mutationResultPath } from './turn-deliverables.ts'

/** How a check ended; `unread` means its own exit status was not recorded. */
export type ProofCheckResult = 'running' | 'passed' | 'failed' | 'unread'

/** One test, build, or lint command that ran. */
export interface ProofCheck {
  readonly callId: string
  readonly label: string
  readonly seq: number
  readonly result: ProofCheckResult
}

/** One approval request and its outcome; an absent outcome is still waiting. */
export interface ProofDecision {
  readonly id: string
  readonly label: string
  readonly time: number
  readonly outcome?: ApprovalOutcome
}

/** One Turn whose changed files the Host summarized. */
export interface ProofChanges {
  readonly turn: number
  readonly seq: number
}

/** Facts accumulated over the loaded part of a Session. */
export interface ProofData {
  /** Turns with a recorded change summary, in order. */
  readonly changes: readonly ProofChanges[]
  /** Paths that file tools wrote, for a workspace without change summaries. */
  readonly written: readonly string[]
  /** Sequence of the last file-tool write. */
  readonly lastWrite: number
  /** Whether a shell command ran; its writes are known only from a change summary. */
  readonly ranCommand: boolean
  readonly checks: readonly ProofCheck[]
  readonly decisions: readonly ProofDecision[]
}

declare module '@deepseek-ai/dsh-client-ui-conversation/client' {
  interface ConversationTurnDataMap {
    /** Facts of the whole loaded Session, published on its latest Turn. */
    proof: ProofData
  }
}

interface ProofState extends ProofData {
  readonly turn: number
  readonly calls: ReadonlyMap<string, { readonly label: string; readonly path: string | null }>
}

const CHECK = new RegExp(
  '(?:^|[\\s;&|(])(?:'
  + '(?:npm|pnpm|yarn|bun)\\s+(?:run\\s+)?(?:test|lint|typecheck|check|build)'
  + '|(?:vitest|jest|pytest|ts[c]|eslint|oxlint|ruff|mypy|ctest|rspec|phpunit)'
  + '|cargo\\s+(?:test|check|clippy|build)|go\\s+(?:test|vet|build)|swift\\s+(?:test|build)'
  + '|make\\s+(?:test|check|lint|build)|xcodebuild|(?:\\./)?gradlew?|mvn'
  + ')(?=$|[\\s:;&|)])',
)

/**
 * Whether a shell command runs tests, a build, or a linter by a widely used name.
 * @param command - complete command line.
 * @returns true when the command names one.
 */
export function isCheckCommand(command: string): boolean {
  return CHECK.test(command)
}

/** A pipe without `pipefail`, or an `||` fallback, replaces the check's exit status with another command's. */
function hidesExitStatus(command: string): boolean {
  return command.includes('||') || (command.includes('|') && !command.includes('pipefail'))
}

function record(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function parseArguments(raw: string): Readonly<Record<string, unknown>> {
  try {
    return record(JSON.parse(raw))
  } catch {
    return {}
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function resultText(content: readonly unknown[]): string {
  return content.map(block => text(record(block).text)).join('\n')
}

function settledResult(check: ProofCheck, failed: boolean, output: string): ProofCheckResult {
  if (check.result === 'unread') return 'unread'
  if (failed || /\[exit code: (?!0\])[^\]]+\]\s*$/.test(output) || /\[(?:killed|terminated|signal)[^\]]*\]\s*$/.test(output)) return 'failed'
  return /moved to background job/.test(output) ? 'unread' : 'passed'
}

/** Session-wide accumulator; it publishes one value on the latest Turn and no view Node. */
export const proofDefinition: ConversationNodeDefinition<ProofState> = {
  kind: 'proof',
  match: (event) => {
    switch (event.type) {
      case 'turn/start':
        return { id: 'session', role: 'start' }
      case 'tool/call':
      case 'approval/asked':
      case 'approval/decided':
        return { id: 'session', role: 'update' }
      case 'tool/result':
        return isAppendSurfaceEvent(event) ? { id: 'session', role: 'update' } : null
      case 'workspace/changes':
        return isChangesEvent(event.data) ? { id: 'session', role: 'update' } : null
      default:
        return null
    }
  },
  start: (_context, match) => {
    if (match.event.type !== 'turn/start') throw /* plain-error: the engine starts a Context only on a matched start event */ new Error('proof start requires turn/start')
    return {
      turn: match.event.data.turn, calls: new Map(), changes: [], written: [], lastWrite: 0, ranCommand: false, checks: [], decisions: [],
    }
  },
  update: ({ state }, { event }) => {
    switch (event.type) {
      case 'turn/start':
        return { ...state, turn: event.data.turn }
      case 'workspace/changes': {
        const changes = { turn: event.data.turn, seq: event.seq }
        return { ...state, changes: [...state.changes.filter(item => item.turn !== changes.turn), changes] }
      }
      case 'tool/call': {
        const callId = String(event.data.callId)
        const args = parseArguments(event.data.arguments)
        const command = text(args.command)
        const label = text(args.description) || command || text(args.file_path) || event.data.name
        const calls = new Map(state.calls)
        calls.set(callId, { label, path: mutationPath(event.data.name, event.data.arguments) })
        const ranCommand = state.ranCommand || command !== ''
        if (!isCheckCommand(command)) return { ...state, calls, ranCommand }
        const unread = args.run_in_background === true || hidesExitStatus(command)
        const check: ProofCheck = { callId, label, seq: event.seq, result: unread ? 'unread' : 'running' }
        return { ...state, calls, ranCommand, checks: [...state.checks, check] }
      }
      case 'tool/result': {
        const { message, meta } = event.data
        const callId = String(message.source.callId)
        const failed = message.isError === true
        const path = state.calls.get(callId)?.path ?? null
        const target = failed || path === null ? null : mutationResultPath(path, meta)
        const settled = state.checks.some(check => check.callId === callId)
          ? {
            checks: state.checks.map(check => check.callId === callId
              ? { ...check, result: settledResult(check, failed, resultText(message.content)) }
              : check),
          }
          : {}
        if (target === null) return { ...state, ...settled }
        const written = state.written.includes(target) ? state.written : [...state.written, target]
        return { ...state, ...settled, written, lastWrite: event.seq }
      }
      case 'approval/asked': {
        const { id, callId, reason, toolName } = event.data
        const label = (callId === undefined ? undefined : state.calls.get(String(callId))?.label) ?? reason ?? toolName
        return { ...state, decisions: [...state.decisions, { id, label, time: event.time }] }
      }
      case 'approval/decided': {
        const { id, outcome } = event.data
        return {
          ...state,
          decisions: state.decisions.map(item => item.id === id ? { ...item, outcome, time: event.time } : item),
        }
      }
      default:
        return state
    }
  },
  buildLocationData: ({ state }, scope, previous) => {
    if (scope !== 'turn' || state === undefined) return null
    const { turn, changes, written, lastWrite, ranCommand, checks, decisions } = state
    if (previous?.kind === 'turn' && previous.turn === turn && previous.key === 'proof'
      && previous.value.changes === changes && previous.value.written === written
      && previous.value.lastWrite === lastWrite && previous.value.ranCommand === ranCommand
      && previous.value.checks === checks && previous.value.decisions === decisions) return previous
    return { kind: 'turn', turn, key: 'proof', value: { changes, written, lastWrite, ranCommand, checks, decisions } }
  },
}

/** A reason why the record does not settle the result. */
export type ProofGap = 'noCheck' | 'changedAfter' | 'failed' | 'unread' | 'untracked' | 'outside' | 'meaning'

/**
 * List what the record leaves open, from the facts alone.
 * @param data - facts of the Session.
 * @param changed - whether any file changed.
 * @returns the open points in reading order; the last one always holds, because no command reads the user's intent.
 */
export function proofGaps(data: ProofData, changed: boolean): readonly ProofGap[] {
  const gaps: ProofGap[] = []
  const latest = data.checks.at(-1)
  if (changed && latest === undefined) gaps.push('noCheck')
  if (latest !== undefined && data.lastWrite > latest.seq) gaps.push('changedAfter')
  if (latest?.result === 'failed') gaps.push('failed')
  if (data.checks.some(check => check.result === 'unread')) gaps.push('unread')
  if (data.ranCommand && data.changes.length === 0) gaps.push('untracked')
  if (data.decisions.some(item => item.outcome === 'allowed-once')) gaps.push('outside')
  return [...gaps, 'meaning']
}
