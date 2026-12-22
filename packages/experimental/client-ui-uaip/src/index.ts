/**
 * Host Remote of the Agents page. It speaks UAIP 1 with the MapleAI gateway on
 * behalf of the identities in one owner-only profile, checks every signature,
 * and gives the browser plain records. Tokens never leave the Host. MAPLE owns
 * the missions and decides every request; this page owns nothing but its view.
 * @module @deepseek-ai/dsh-client-ui-uaip
 */
import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {
  Approval, Board, CancelRequest, DecideRequest, MissionEvent, MissionInput, MissionState, MissionView, Note, Receipt, StartRequest,
  UaipErrorCode, MissionWorkspace,
} from './types.ts'
import { CARRIED, loadProfile, UaipError, verifyNote } from './uaip.ts'
import type { AgentRecord, EventRecord, MissionRecord, Seat } from './uaip.ts'

export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Remote controller of the Agents page. */
    uaipPanel: UaipPanelController
  }
}

/** Configuration of the Agents page. */
export interface Config {
  /** Absolute path of a `uaip/profile-1` file; empty leaves the page unconnected. */
  profile?: string
  /** The surface name MAPLE records with what a person says here. */
  surface?: 'wish' | 'wish-pro'
  /** Pause between reads of the mission list. */
  refreshMs?: number
}

const FINAL: ReadonlySet<MissionState> = new Set(['completed', 'suspended', 'rejected', 'cancelled', 'expired', 'stale'])

/** Wait, or return at once when the observer leaves. */
async function pause(ms: number, signal: AbortSignal): Promise<void> {
  try {
    await delay(ms, undefined, { signal })
  } catch (error) {
    if (!signal.aborted) throw error
  }
}

function codeOf(error: unknown): UaipErrorCode {
  return error instanceof UaipError ? error.code : 'unavailable'
}

function failed(error: unknown): RemoteError {
  const reason = codeOf(error)
  return new RemoteError('uaip/failed', reason, { reason }, { cause: error })
}

/** Whether the observer left, read afresh after each wait. */
function left(signal: AbortSignal): boolean {
  return signal.aborted
}

async function guarded<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    throw failed(error)
  }
}

function eventView(record: EventRecord): MissionEvent {
  const { surface } = record.data
  return { id: record.id, type: record.type, at: record.at, surface: typeof surface === 'string' ? surface : null }
}

/** Write one finding for a person: plain text and lists of it as they are, anything else as JSON. */
function valueText(value: unknown): string {
  if (typeof value === 'string') return value
  if (!Array.isArray(value)) return JSON.stringify(value)
  return value.length === 0 ? '—' : value.map(valueText).join(', ')
}

/** List every value on its own row, so no value can look like part of another. */
function valuesView(values: Readonly<Record<string, unknown>>, within = ''): { readonly name: string; readonly value: string }[] {
  return Object.entries(values).flatMap(([key, value]) => {
    const name = `${within}${key}`
    const nested = typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length > 0
    return nested ? valuesView(value as Readonly<Record<string, unknown>>, `${name} › `) : [{ name, value: valueText(value) }]
  })
}

function agentView(agent: AgentRecord): MissionWorkspace['agent'] {
  const { package: _package, policy, ...shown } = agent
  return { ...shown, carried: policy === CARRIED }
}

/** Remote face of the platform for the Agents page. */
export default class UaipPanelController extends TypertRemoteService {
  static Config: z<Config> = z.object({
    profile: z.string().default(''),
    surface: z.union(['wish', 'wish-pro'] as const).default('wish'),
    refreshMs: z.number().min(250).default(2_000),
  })

  private readonly config: Required<Config>

  constructor(ctx: Context, config: Config) {
    super(ctx, 'uaipPanel')
    this.config = UaipPanelController.Config(config) as Required<Config>
    if (this.config.profile !== '' && !isAbsolute(this.config.profile)) {
      throw /* plain-error: Startup configuration refusal shown to the operator. */ new Error('The UAIP profile must be an absolute path.')
    }
  }

  private async seats(): Promise<Seat[]> {
    return this.config.profile === '' ? [] : await loadProfile(this.config.profile)
  }

  private async seat(ecosystem: string): Promise<Seat> {
    const seat = (await this.seats()).find(candidate => candidate.name === ecosystem)
    if (seat === undefined) throw new UaipError('denied')
    return seat
  }

  /**
   * Follow every workspace and its missions.
   * @param signal - Client observation lifetime.
   * @returns the current board, then a board whenever it changes.
   */
  @Remote({ mode: 'stream' })
  async *follow(signal: AbortSignal): AsyncIterable<Board> {
    let shown = ''
    while (!signal.aborted) {
      const board = await this.board(signal)
      const text = JSON.stringify(board)
      if (text !== shown) {
        shown = text
        yield board
      }
      await pause(this.config.refreshMs, signal)
    }
  }

  private async board(signal: AbortSignal): Promise<Board> {
    if (this.config.profile === '') return { connection: 'unset', workspaces: [], missions: [] }
    let seats: Seat[]
    try {
      seats = await this.seats()
    } catch (error) {
      void error // An unreadable profile and a stopped platform need the same action from the person.
      return { connection: 'offline', workspaces: [], missions: [] }
    }
    const found = await Promise.all(seats.map(async (seat) => {
      try {
        const [who, agents, missions] = await Promise.all([seat.context(signal), seat.agents(signal), seat.missions(signal)])
        const agent = agents[0]
        const workspace: MissionWorkspace = {
          ecosystem: seat.name, can: who.can, agent: agent === undefined ? null : agentView(agent), error: null,
        }
        return { workspace, missions: missions.map(({ id, state, created }) => ({ id, ecosystem: seat.name, state, created })) }
      } catch (error) {
        const workspace: MissionWorkspace = { ecosystem: seat.name, can: [], agent: null, error: codeOf(error) }
        return { workspace, missions: [] }
      }
    }))
    return {
      connection: found.some(({ workspace }) => workspace.error === null) ? 'ready' : 'offline',
      workspaces: found.map(({ workspace }) => workspace),
      missions: found.flatMap(({ missions }) => missions).sort((a, b) => b.created - a.created),
    }
  }

  /**
   * Follow one mission, whichever surface started it. A dropped connection is
   * reopened after the last event seen, so nothing is missed or repeated.
   * @param ecosystem - the workspace it belongs to.
   * @param missionId - the mission.
   * @param signal - Client observation lifetime.
   * @returns the mission after each change; `offline` marks a last known state.
   */
  @Remote({ mode: 'stream' })
  async *watch(ecosystem: string, missionId: string, signal: AbortSignal): AsyncIterable<MissionView> {
    const seat = await guarded(() => this.seat(ecosystem))
    const events: MissionEvent[] = []
    let view: MissionView | undefined
    while (!signal.aborted) {
      try {
        for await (const frame of seat.events(missionId, events.at(-1)?.id ?? 0, signal)) {
          if (frame.kind === 'event') {
            events.push(eventView(frame.event))
            continue
          }
          view = await this.view(seat, await seat.mission(missionId, signal), [...events], signal)
          yield view
        }
      } catch (error) {
        if (left(signal)) return
        if (view === undefined) throw failed(error)
        if (!view.offline) {
          view = { ...view, offline: true }
          yield view
        }
      }
      // A stopped mission can still turn stale when its sources change.
      const settled = view !== undefined && !view.offline && FINAL.has(view.state)
      await pause(settled ? this.config.refreshMs * 5 : this.config.refreshMs, signal)
    }
  }

  private async view(seat: Seat, record: MissionRecord, events: readonly MissionEvent[], signal: AbortSignal): Promise<MissionView> {
    let approval: Approval | null = null
    let input: MissionInput | 'untrusted' | null = null
    let receipt: Receipt | 'untrusted' | null = null
    if (record.state !== 'stale') {
      const { scope, body } = await seat.approval(record.id, signal)
      approval = {
        scope, agent: body.agent, tool: body.tool, policy: body.policy, model: body.model.provider, version: body.version,
        evidence: body.evidence.map(({ source, text }) => ({ source, text })),
      }
      if (body.policy === CARRIED) {
        try {
          const { text, body: { title, synthetic, subject, claim } } = await seat.input(record.id, body, signal)
          input = { title, synthetic, subject, claim: valuesView(claim), text }
        } catch (error) {
          if (codeOf(error) !== 'untrusted') throw error
          input = 'untrusted'
        }
      }
    }
    if (record.state === 'completed') {
      try {
        const body = await seat.receipt(record.id, signal, input === null || input === 'untrusted' ? undefined : input.text)
        receipt = {
          finding: valuesView(body.result.finding),
          completed: body.completed_at, attempts: body.attempts.length, tokens: body.call.tokens, digest: body.digest,
        }
      } catch (error) {
        if (codeOf(error) !== 'untrusted') throw error
        receipt = 'untrusted'
      }
    }
    const notes = record.notes.flatMap((signed): Note[] => {
      try {
        const { kind, surface, text, at } = verifyNote(signed, seat.key)
        return [{ kind, surface, text, at }]
      } catch (error) {
        void error // A note that fails its check is not shown as something a person said.
        return []
      }
    })
    const { id, state, objective, created, deadline, reason } = record
    return {
      id, ecosystem: seat.name, state, objective, created, deadline, reason, events, notes, approval, input, receipt, offline: false,
    }
  }

  /**
   * Ask an industry agent for a mission.
   * @param request - the workspace and the person's own words.
   * @param signal - cancellation of the request, not of the mission.
   * @returns the mission's id.
   */
  @Remote
  async start(request: StartRequest, signal: AbortSignal): Promise<string> {
    return await guarded(async () => {
      const seat = await this.seat(request.ecosystem)
      const agent = (await seat.agents(signal))[0]
      if (agent === undefined) throw new UaipError('not_found')
      const id = randomUUID()
      await seat.start({ id, package: agent.package, message: request.message, surface: this.config.surface }, signal)
      return id
    })
  }

  /**
   * Record a person's decision about the exact scope the page showed.
   * @param request - the mission, the scope digest, and the decision.
   * @param signal - cancellation of the request.
   */
  @Remote
  async decide(request: DecideRequest, signal: AbortSignal): Promise<void> {
    await guarded(async () => {
      await (await this.seat(request.ecosystem)).decide(request.missionId, request.scope, request.decision, signal)
    })
  }

  /**
   * Stop a mission.
   * @param request - the mission and its scope digest.
   * @param signal - cancellation of the request.
   */
  @Remote
  async cancel(request: CancelRequest, signal: AbortSignal): Promise<void> {
    await guarded(async () => {
      await (await this.seat(request.ecosystem)).cancel(request.missionId, request.scope, signal)
    })
  }
}
