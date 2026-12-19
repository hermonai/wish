/**
 * Durable engineering missions for Wish: a mission records an objective,
 * acceptance criteria, and constraints; solution candidates explore it in
 * isolated Git worktrees through a Wish Session or a deterministic script; the
 * Host verifies every candidate independently with the same checks; reviewers
 * annotate candidate code and send batched revision requests; and the
 * attention Inbox gathers every decision that needs a human.
 *
 * The service never grants authority: approvals and questions raised inside a
 * candidate Session are observed and routed to that Session's existing
 * answerers, and only a human actor may select a candidate or complete a mission.
 * @module @deepseek-ai/dsh-mission
 */

import { randomUUID } from 'node:crypto'
import { access, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { brandString } from '@deepseek-ai/dsh-brand'
import type {} from '@deepseek-ai/dsh-storage-domain'
import type {} from '@deepseek-ai/dsh-subprocess'
import type { Session, SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import type { ApprovalOutcome, ApprovalRequestEvent } from '@deepseek-ai/dsh-user-approval/types'
import type { AskUserQuestionAnswer, AskUserQuestionRequestEvent } from '@deepseek-ai/dsh-user-questions/types'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import { errorMessage } from '@deepseek-ai/dsh-error'
import {
  ACTIVE_STATUSES,
  CLOSED_STATUSES,
  candidatePrompt,
  compareCandidates,
  derivedActiveStatus,
  evaluateEligibility,
  excerptOf,
  latestRun,
  parseMetrics,
  reanchor,
  revisionInstruction,
  sha256,
  transitionRefusal,
} from './domain.ts'
import { MissionError } from './error.ts'
import { Git, runProcess } from './git.ts'
import { missionDomain, scriptedAgentSchema } from './schema.ts'
import type {
  AcceptanceCriterion,
  AnnotateRequest,
  AnnotationId,
  AttentionId,
  AttentionItem,
  AttentionKind,
  AttentionOption,
  CandidateFileDiff,
  CandidateId,
  CheckResult,
  CreateCandidateRequest,
  CreateMissionRequest,
  EngineeringMission,
  MissionActor,
  MissionBoard,
  MissionConstraint,
  MissionDetail,
  MissionId,
  MetricSpec,
  MissionStatus,
  MissionSummary,
  ReviewAnnotation,
  ReviewBatch,
  ReviewBatchId,
  RunEnvironment,
  ScriptStep,
  ScriptedAgent,
  SolutionCandidate,
  VerificationRun,
  VerificationRunId,
} from './types.ts'

export type * from './types.ts'
export { MISSION_ERROR_CODES, MissionError } from './error.ts'
export type { MissionErrorCode } from './error.ts'
export {
  MISSION_TRANSITIONS, compareCandidates, evaluateEligibility, parseMetrics, reanchor, revisionInstruction, transitionRefusal,
} from './domain.ts'
export { missionDomain, scriptedAgentSchema } from './schema.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    missions: MissionService
  }
}

/** Configuration of the mission service. */
export interface Config {
  /** Git executable name or absolute path. */
  gitCommand?: string
  /** Deadline of one Git command. */
  gitTimeoutMs?: number
  /** Termination grace period for every process the service starts. */
  graceMs?: number
  /** Bound of collected Git output per stream. */
  maxOutputBytes?: number
  /** Bound of collected check output per stream. */
  checkOutputBytes?: number
  /** Default deadline of a check that declares none. */
  defaultCheckTimeoutMs?: number
  /** Candidate checkouts directory, relative to the repository top level. */
  worktreeDirectory?: string
  /** Prefix of candidate branch names. */
  branchPrefix?: string
  /** Default most candidates per mission. */
  defaultMaxCandidates?: number
  /** Default most concurrently running candidate agents per mission. */
  defaultMaxConcurrentAgents?: number
  /** Pause between steps of a scripted agent, so its activity is observable; 0 runs steps back to back. */
  scriptStepDelayMs?: number
  /** Most bytes of a file returned for review. */
  maxReviewFileBytes?: number
}

/** The owner acting through the Host's own interfaces. */
export const OWNER: MissionActor = { kind: 'human', id: 'owner' }
const SYSTEM: MissionActor = { kind: 'system', id: 'missions' }

const TAIL_BYTES = 4096

/** A request currently waiting on a human for a candidate Session or script. */
interface PendingQuestion {
  readonly resolve: (answer: string) => void
}

/** Running scripted or Session work of one candidate. */
interface RunningWork {
  readonly controller: AbortController
  readonly done: Promise<void>
}

/** Approval and question requests of candidate Sessions, keyed by the attention item they opened. */
type Waiter = { readonly settle: () => void }

/**
 * Mission service: durable records, candidate worktrees, independent
 * verification, review routing, and the attention Inbox.
 */
export class MissionService extends Service {
  static inject = ['storageDomain', 'subprocess']

  static Config: z<Config> = z.object({
    gitCommand: z.string().default('git'),
    gitTimeoutMs: z.number().default(60_000),
    graceMs: z.number().default(2_000),
    maxOutputBytes: z.number().default(4_194_304),
    checkOutputBytes: z.number().default(1_048_576),
    defaultCheckTimeoutMs: z.number().default(600_000),
    worktreeDirectory: z.string().default('.wish/worktrees'),
    branchPrefix: z.string().default('wish/mission/'),
    defaultMaxCandidates: z.number().default(6),
    defaultMaxConcurrentAgents: z.number().default(3),
    scriptStepDelayMs: z.number().default(0),
    maxReviewFileBytes: z.number().default(1_048_576),
  })

  private readonly config: Required<Config>
  private readonly git: Git
  private domain: Domain<typeof missionDomain> | undefined
  private readonly chains = new Map<MissionId, Promise<unknown>>()
  private readonly sessionCandidates = new Map<SessionId, CandidateId>()
  private readonly running = new Map<CandidateId, RunningWork>()
  private readonly questions = new Map<AttentionId, PendingQuestion>()
  private readonly waiters = new Map<AttentionId, Waiter>()
  private readonly followers = new Set<() => void>()
  private readonly lifetime = new AbortController()
  private version = 0

  constructor(ctx: Context, config: Config = {}) {
    super(ctx, 'missions')
    this.config = MissionService.Config(config) as Required<Config>
    for (const key of ['gitTimeoutMs', 'graceMs', 'maxOutputBytes', 'checkOutputBytes', 'defaultCheckTimeoutMs',
      'defaultMaxCandidates', 'defaultMaxConcurrentAgents', 'maxReviewFileBytes'] as const) {
      if (!Number.isSafeInteger(this.config[key]) || this.config[key] <= 0) {
        throw new Error(`missions: ${key} must be a positive integer`)
      }
    }
    if (!Number.isSafeInteger(this.config.scriptStepDelayMs) || this.config.scriptStepDelayMs < 0) {
      throw new Error('missions: scriptStepDelayMs must be a nonnegative integer')
    }
    if (isAbsolute(this.config.worktreeDirectory) || this.config.worktreeDirectory.split(/[\\/]/).includes('..')) {
      throw new Error('missions: worktreeDirectory must be a relative path inside the repository')
    }
    this.git = new Git(ctx, this.config)
  }

  protected async [Service.init](): Promise<void> {
    const domain = await this.ctx.storageDomain.open(missionDomain)
    this.domain = domain
    this.ctx.effect(() => () => {
      this.lifetime.abort(new MissionError('the mission service stopped', 'MISSION_UNAVAILABLE'))
      for (const notify of this.followers) notify()
      return Promise.allSettled([...this.running.values()].map(work => work.done)).then(() => domain.close())
    }, 'missions: stop work and close the store')
    await this.reconcileAfterStart()
    this.ctx.on('session/event', (session, event) => { this.observeSessionEvent(session, event) })
    this.ctx.on('approval/request', async (request: ApprovalRequestEvent, next: () => Promise<ApprovalOutcome>) => {
      return await this.observeRequest(request.agent.id, 'approval-requested', {
        title: `Approval requested for ${request.toolName}`,
        detail: request.reason ?? `The agent asks to run ${request.toolName}.`,
        key: `approval:${request.callId ?? request.toolName}`,
      }, next)
    }, { prepend: true })
    this.ctx.on('user-questions/request', async (request: AskUserQuestionRequestEvent, next: () => Promise<AskUserQuestionAnswer>) => {
      const agent = request.agent
      if (agent === undefined) return await next()
      return await this.observeRequest(agent.id, 'clarification-required', {
        title: request.questions[0]?.question ?? 'The agent asks a question',
        detail: request.questions.map(question => question.question).join('\n'),
        key: `question:${request.questions.map(question => question.id).join(',')}`,
      }, next)
    }, { prepend: true })
  }

  // ── Reads ──────────────────────────────────────────────────────────────────

  /**
   * The mission list and every open attention item, newest first.
   * @returns the board.
   */
  board(): MissionBoard {
    const domain = this.store()
    const missions: MissionSummary[] = []
    for (const [, mission] of domain.table('missions').entries()) {
      const candidates = this.candidatesOf(mission.id)
      missions.push({
        id: mission.id,
        title: mission.title,
        status: mission.status,
        repositoryRoot: mission.repositoryRoot,
        candidates: candidates.filter(candidate => !candidate.baseline).length,
        runningAgents: candidates.filter(candidate => candidate.status === 'running' || candidate.status === 'waiting').length,
        openAttention: this.attentionOf(mission.id).filter(item => item.status === 'open').length,
        updatedAt: mission.updatedAt,
      })
    }
    missions.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    const inbox = [...domain.table('attention').entries()].map(([, item]) => item)
      .filter(item => item.status === 'open')
      .sort((left, right) => priorityRank(left) - priorityRank(right) || right.updatedAt.localeCompare(left.updatedAt))
    return { missions, inbox, version: this.version }
  }

  /**
   * Every record of one mission with its comparison.
   * @param missionId - the mission.
   * @returns the detail.
   * @throws {MissionError} `MISSION_NOT_FOUND`.
   */
  detail(missionId: MissionId): MissionDetail {
    const mission = this.mission(missionId)
    const candidates = this.candidatesOf(missionId)
    const runs = this.runsOf(missionId)
    const annotations = this.annotationsOf(missionId)
    return {
      mission,
      candidates,
      runs,
      annotations,
      batches: [...this.store().table('batches').entries()].map(([, batch]) => batch)
        .filter(batch => batch.missionId === missionId).sort((left, right) => left.sentAt.localeCompare(right.sentAt)),
      attention: this.attentionOf(missionId),
      comparison: compareCandidates(mission, candidates, runs, annotations, now()),
    }
  }

  /**
   * Stream the board: the current board first, then a board after each change.
   * Intermediate boards may be skipped when the reader is slower than changes.
   * @param signal - ends the stream.
   * @returns boards in publication order.
   */
  async *follow(signal: AbortSignal): AsyncIterable<MissionBoard> {
    let seen = -1
    while (!signal.aborted && !this.lifetime.signal.aborted) {
      if (this.version !== seen) {
        seen = this.version
        yield this.board()
        continue
      }
      await new Promise<void>((resolveWait) => {
        const wake = (): void => {
          this.followers.delete(wake)
          signal.removeEventListener('abort', wake)
          resolveWait()
        }
        this.followers.add(wake)
        signal.addEventListener('abort', wake, { once: true })
      })
    }
  }

  // ── Missions ───────────────────────────────────────────────────────────────

  /**
   * Create a mission. The base revision resolves to a commit now, so every
   * candidate starts from the same code even when the branch moves later.
   * @param request - objective, repository, criteria, and constraints.
   * @param actor - creator.
   * @param signal - cancellation of Git reads.
   * @returns the stored mission, `ready` when it has acceptance criteria, otherwise `draft`.
   * @throws {MissionError} `MISSION_INVALID_ARGUMENT` or `MISSION_COMMAND_FAILED`.
   */
  async create(request: CreateMissionRequest, actor: MissionActor, signal: AbortSignal): Promise<EngineeringMission> {
    const title = request.title.trim()
    const objective = request.objective.trim()
    if (title.length === 0 || objective.length === 0) {
      throw new MissionError('a mission needs a title and an objective', 'MISSION_INVALID_ARGUMENT')
    }
    if (!isAbsolute(request.repository)) {
      throw new MissionError('the repository must be an absolute path', 'MISSION_INVALID_ARGUMENT')
    }
    const root = await realpath(await this.git.topLevel(request.repository, signal))
    const baseRef = request.baseRef?.trim() || 'HEAD'
    const baseCommit = await this.git.commit(root, baseRef, signal)
    const criteria = (request.acceptanceCriteria ?? []).map((input, index) => criterionOf(input, index, this.config.defaultCheckTimeoutMs))
    const constraints = (request.constraints ?? []).map(constraintOf)
    const stamp = now()
    const id = brandString<MissionId>(`mis_${randomUUID()}`)
    const status: MissionStatus = criteria.length > 0 ? 'ready' : 'draft'
    const mission: EngineeringMission = {
      id,
      schemaVersion: 1,
      title,
      objective,
      repositoryRoot: root,
      baseCommit,
      baseRef,
      acceptanceCriteria: criteria,
      constraints,
      knowledgeReferences: (request.knowledgeReferences ?? []).map((reference, index) => ({
        id: `k${index + 1}`, title: reference.title, uri: reference.uri, revision: isAbsolute(reference.uri) ? null : baseCommit,
      })),
      verificationPolicy: { independent: true, requireCurrentRevision: true },
      budget: {
        maxCandidates: positive(request.budget?.maxCandidates, this.config.defaultMaxCandidates),
        maxConcurrentAgents: positive(request.budget?.maxConcurrentAgents, this.config.defaultMaxConcurrentAgents),
      },
      status,
      selectedCandidateId: null,
      completionException: null,
      history: [{ from: null, to: status, at: stamp, actor, reason: 'mission created', revision: 1 }],
      revision: 1,
      createdAt: stamp,
      updatedAt: stamp,
      createdBy: actor,
    }
    await this.store().table('missions').put(id, mission)
    this.changed()
    return mission
  }

  /**
   * Change a mission's status under the lifecycle and authority rules.
   * @param missionId - the mission.
   * @param to - requested status.
   * @param reason - why, recorded in the history.
   * @param actor - who.
   * @param options - the revision the caller read, and a written exception for completion without an eligible selection.
   * @returns the updated mission.
   * @throws {MissionError} `MISSION_CONFLICT` for a stale revision, `MISSION_TRANSITION_REFUSED` for a refused change.
   */
  async transition(
    missionId: MissionId,
    to: MissionStatus,
    reason: string,
    actor: MissionActor,
    options: { readonly expectedRevision?: number; readonly exception?: string } = {},
  ): Promise<EngineeringMission> {
    return await this.exclusive(missionId, async () => {
      const mission = this.mission(missionId)
      if (options.expectedRevision !== undefined && options.expectedRevision !== mission.revision) {
        throw new MissionError(`mission ${missionId} is at revision ${mission.revision}, not ${options.expectedRevision}`, 'MISSION_CONFLICT')
      }
      const exception = options.exception?.trim() || null
      const refusal = transitionRefusal(mission, to, actor, this.selectionEligible(mission), exception)
      if (refusal !== undefined) throw new MissionError(refusal, 'MISSION_TRANSITION_REFUSED')
      const updated = await this.writeTransition(mission, to, actor, reason.trim() || `moved to ${to}`, {
        completionException: to === 'completed' ? exception : mission.completionException,
      })
      if (CLOSED_STATUSES.includes(to)) {
        for (const candidate of this.candidatesOf(missionId)) await this.stopWork(candidate.id)
        await this.resolveAttention(item => item.missionId === missionId, `the mission is ${to}`)
      }
      return updated
    })
  }

  // ── Candidates ─────────────────────────────────────────────────────────────

  /**
   * Create a candidate in a new worktree on a new branch at the mission base.
   * @param request - label, approach, and executor.
   * @param actor - creator.
   * @param signal - cancellation of Git commands.
   * @returns the candidate, `ready` once its checkout exists.
   * @throws {MissionError} `MISSION_BUDGET_EXCEEDED`, `MISSION_TRANSITION_REFUSED` for a closed mission,
   *   `MISSION_CONFLICT` when the branch or path exists, or a Git failure.
   */
  async createCandidate(request: CreateCandidateRequest, actor: MissionActor, signal: AbortSignal): Promise<SolutionCandidate> {
    const mission = this.mission(request.missionId)
    this.requireOpen(mission)
    const label = request.label.trim()
    if (label.length === 0) throw new MissionError('a candidate needs a label', 'MISSION_INVALID_ARGUMENT')
    const baseline = request.executor.kind === 'baseline'
    if (baseline && this.candidatesOf(mission.id).some(candidate => candidate.baseline)) {
      throw new MissionError('the mission already has a baseline', 'MISSION_CONFLICT')
    }
    if (!baseline && this.candidatesOf(mission.id).filter(candidate => !candidate.baseline).length >= mission.budget.maxCandidates) {
      await this.raise(mission.id, {
        kind: 'budget-exceeded',
        key: `budget:candidates:${mission.id}`,
        candidateId: null,
        sessionId: null,
        priority: 'normal',
        title: 'Candidate limit reached',
        detail: `The mission already has ${mission.budget.maxCandidates} candidates.`,
        why: 'Parallel exploration is budgeted; a person decides whether to clean up a candidate or raise the limit.',
        options: [{ id: 'acknowledge', label: 'Acknowledge', effect: 'Closes this notice; no candidate is created.', reversible: true, mode: 'answer' }],
      })
      throw new MissionError(`the mission allows at most ${mission.budget.maxCandidates} candidates`, 'MISSION_BUDGET_EXCEEDED')
    }
    const id = brandString<CandidateId>(`cand_${randomUUID()}`)
    const slug = baseline ? 'baseline' : `${slugOf(label)}-${id.slice(5, 11)}`
    const missionSlug = mission.id.slice(4, 12)
    const branch = `${this.config.branchPrefix}${missionSlug}/${slug}`
    const worktreePath = join(mission.repositoryRoot, this.config.worktreeDirectory, missionSlug, slug)
    if (await this.git.hasBranch(mission.repositoryRoot, branch, signal)) {
      throw new MissionError(`branch ${branch} already exists; choose another label`, 'MISSION_CONFLICT')
    }
    if (await exists(worktreePath)) {
      throw new MissionError(`checkout path ${worktreePath} already exists; it is never overwritten`, 'MISSION_CONFLICT')
    }
    const stamp = now()
    const candidate: SolutionCandidate = {
      id,
      missionId: mission.id,
      label,
      approach: request.approach.trim(),
      executor: request.executor,
      baseline,
      baseCommit: mission.baseCommit,
      branch,
      worktreePath,
      status: 'creating',
      sessionId: null,
      revision: null,
      changedFiles: [],
      activity: { lastActivityAt: stamp, lastEvent: 'creating checkout', currentTool: null, turns: 0 },
      revisionRequests: 0,
      error: null,
      createdAt: stamp,
      updatedAt: stamp,
      createdBy: actor,
    }
    await this.putCandidate(candidate)
    try {
      await mkdir(dirname(worktreePath), { recursive: true })
      await this.ensureIgnored(mission.repositoryRoot)
      await this.git.addWorktree(mission.repositoryRoot, worktreePath, branch, mission.baseCommit, signal)
      const revision = await this.git.snapshot(worktreePath, signal)
      return await this.updateCandidate(id, current => ({
        ...current, status: 'ready', revision, activity: { ...current.activity, lastActivityAt: now(), lastEvent: 'checkout created' },
      }))
    } catch (error) {
      await this.updateCandidate(id, current => ({ ...current, status: 'failed', error: errorMessage(error) }))
      throw error
    }
  }

  /**
   * Start a candidate's agent: a Wish Session in the checkout receives the
   * mission prompt, or the candidate's script runs.
   * @param candidateId - the candidate.
   * @param actor - who starts it.
   * @param signal - cancellation of the start itself.
   * @returns the running candidate.
   * @throws {MissionError} `MISSION_BUDGET_EXCEEDED`, `MISSION_TRANSITION_REFUSED`, or `MISSION_UNAVAILABLE`.
   */
  async start(candidateId: CandidateId, actor: MissionActor, signal: AbortSignal): Promise<SolutionCandidate> {
    const candidate = this.candidate(candidateId)
    const mission = this.mission(candidate.missionId)
    this.requireOpen(mission)
    if (candidate.baseline) throw new MissionError('the baseline has no agent', 'MISSION_INVALID_ARGUMENT')
    if (!['ready', 'idle', 'failed', 'cancelled'].includes(candidate.status)) {
      throw new MissionError(`a ${candidate.status} candidate cannot start`, 'MISSION_TRANSITION_REFUSED')
    }
    const active = this.candidatesOf(mission.id).filter(other => other.status === 'running' || other.status === 'waiting').length
    if (active >= mission.budget.maxConcurrentAgents) {
      await this.raise(mission.id, {
        kind: 'budget-exceeded',
        key: `budget:agents:${mission.id}`,
        candidateId,
        sessionId: null,
        priority: 'normal',
        title: `${candidate.label} is waiting for an agent slot`,
        detail: `${active} candidate agents are already running; the mission allows ${mission.budget.maxConcurrentAgents}.`,
        why: 'Running agents consume model budget and machine resources; a person decides which candidate runs.',
        options: [{ id: 'acknowledge', label: 'Acknowledge', effect: 'Closes this notice; start the candidate again when a slot frees.', reversible: true, mode: 'answer' }],
      })
      throw new MissionError(`the mission allows ${mission.budget.maxConcurrentAgents} running agents`, 'MISSION_BUDGET_EXCEEDED')
    }
    await this.promoteToRunning(mission.id, `${candidate.label} started`, actor)
    if (candidate.executor.kind === 'scripted') {
      const updated = await this.updateCandidate(candidateId, current => ({
        ...current, status: 'running', error: null, activity: { ...current.activity, lastActivityAt: now(), lastEvent: 'script started', turns: current.activity.turns + 1 },
      }))
      this.launchScript(updated, 'steps')
      return updated
    }
    if (candidate.executor.kind !== 'session') throw new MissionError('this candidate has no agent', 'MISSION_INVALID_ARGUMENT')
    const controller = this.ctx.get('sessionController')
    if (controller === undefined) {
      throw new MissionError('Session candidates need the Session controller, which this composition does not load', 'MISSION_UNAVAILABLE')
    }
    let sessionId = candidate.sessionId
    if (sessionId === null) {
      const created = await controller.create({
        cwd: candidate.worktreePath,
        ...candidate.executor.agentPreset === null ? {} : { agentPreset: candidate.executor.agentPreset },
      })
      sessionId = created.sessionId
      this.sessionCandidates.set(sessionId, candidateId)
      await this.updateCandidate(candidateId, current => ({ ...current, sessionId }))
    }
    const running = await this.updateCandidate(candidateId, current => ({
      ...current, status: 'running', error: null, activity: { ...current.activity, lastActivityAt: now(), lastEvent: 'prompt sent' },
    }))
    await this.prompt(sessionId, candidatePrompt(mission, running), signal)
    return running
  }

  /**
   * Send a free-form instruction to a candidate's Session.
   * @param candidateId - the candidate.
   * @param text - the instruction.
   * @param signal - cancellation.
   * @throws {MissionError} `MISSION_INVALID_ARGUMENT` for a candidate without a Session.
   */
  async instruct(candidateId: CandidateId, text: string, signal: AbortSignal): Promise<void> {
    const candidate = this.candidate(candidateId)
    if (candidate.sessionId === null) throw new MissionError('only a started Session candidate takes instructions', 'MISSION_INVALID_ARGUMENT')
    if (text.trim().length === 0) throw new MissionError('the instruction is empty', 'MISSION_INVALID_ARGUMENT')
    await this.prompt(candidate.sessionId, text.trim(), signal)
  }

  /**
   * Stop a candidate's agent. A Session candidate's current turn is cancelled;
   * a script stops before its next step. Its checkout is kept.
   * @param candidateId - the candidate.
   * @returns the cancelled candidate.
   */
  async cancel(candidateId: CandidateId): Promise<SolutionCandidate> {
    const candidate = this.candidate(candidateId)
    await this.stopWork(candidateId)
    if (candidate.sessionId !== null) {
      const controller = this.ctx.get('sessionController')
      try {
        if (controller !== undefined) controller.cancel({ sessionId: candidate.sessionId })
      } catch (error) {
        // A Session that is not live has no turn to cancel; the candidate is still marked cancelled.
        this.ctx.logger.debug(`missions: cancel of an idle Session: ${errorMessage(error)}`)
      }
    }
    return await this.updateCandidate(candidateId, current => ({
      ...current, status: 'cancelled', activity: { ...current.activity, currentTool: null, lastActivityAt: now(), lastEvent: 'cancelled' },
    }))
  }

  /**
   * Record the candidate checkout's current state and its changed files.
   * @param candidateId - the candidate.
   * @param signal - cancellation.
   * @returns the candidate with its new revision.
   */
  async refresh(candidateId: CandidateId, signal: AbortSignal): Promise<SolutionCandidate> {
    const candidate = this.candidate(candidateId)
    if (candidate.status === 'cleaned') return candidate
    const revision = await this.git.snapshot(candidate.worktreePath, signal)
    const changedFiles = await this.git.changedFiles(candidate.worktreePath, candidate.baseCommit, revision, signal)
    const updated = await this.updateCandidate(candidateId, current => ({ ...current, revision, changedFiles }))
    if (revision !== candidate.revision) await this.reanchorAnnotations(updated, signal)
    return updated
  }

  /**
   * Base and candidate text of one file for review.
   * @param candidateId - the candidate.
   * @param path - repository-relative path.
   * @param signal - cancellation.
   * @returns both texts at the candidate's recorded revision.
   */
  async fileDiff(candidateId: CandidateId, path: string, signal: AbortSignal): Promise<CandidateFileDiff> {
    const candidate = this.candidate(candidateId)
    if (candidate.revision === null) throw new MissionError('the candidate has no recorded revision yet', 'MISSION_CONFLICT')
    const [base, head] = await Promise.all([
      this.git.fileAt(candidate.worktreePath, candidate.baseCommit, path, signal),
      this.git.fileAt(candidate.worktreePath, candidate.revision, path, signal),
    ])
    const limit = this.config.maxReviewFileBytes
    const cut = (text: string | undefined): string | null => text === undefined ? null : text.slice(0, limit)
    return {
      path,
      baseText: cut(base?.text),
      candidateText: cut(head?.text),
      revision: candidate.revision,
      truncated: (base?.truncated ?? false) || (head?.truncated ?? false)
        || (base?.text.length ?? 0) > limit || (head?.text.length ?? 0) > limit,
    }
  }

  // ── Verification ───────────────────────────────────────────────────────────

  /**
   * Run every check criterion in each named candidate's checkout, baseline
   * first, one candidate at a time so measurements do not compete.
   * @param missionId - the mission.
   * @param candidateIds - candidates to verify; every verifiable candidate when `null`.
   * @param actor - who asked.
   * @param signal - cancellation; an aborted run is recorded as interrupted.
   * @returns the completed runs.
   */
  async verify(
    missionId: MissionId,
    candidateIds: readonly CandidateId[] | null,
    actor: MissionActor,
    signal: AbortSignal,
  ): Promise<VerificationRun[]> {
    const mission = this.mission(missionId)
    this.requireOpen(mission)
    const targets = this.candidatesOf(missionId)
      .filter(candidate => candidate.status !== 'cleaned' && candidate.status !== 'creating' && candidate.status !== 'failed')
      .filter(candidate => candidateIds === null || candidateIds.includes(candidate.id))
      .sort((left, right) => Number(right.baseline) - Number(left.baseline))
    if (targets.length === 0) throw new MissionError('no candidate can be verified', 'MISSION_INVALID_ARGUMENT')
    const environment = await this.environment(mission.repositoryRoot, signal)
    const runs: VerificationRun[] = []
    for (const target of targets) runs.push(await this.verifyOne(mission, target.id, environment, actor, signal))
    await this.afterVerification(missionId)
    return runs
  }

  // ── Review ─────────────────────────────────────────────────────────────────

  /**
   * Draft a review annotation on the candidate's recorded revision.
   * @param request - candidate, path, range, and comment.
   * @param actor - reviewer.
   * @param signal - cancellation of the file read.
   * @returns the draft annotation.
   * @throws {MissionError} `MISSION_INVALID_ARGUMENT` for a range outside the file.
   */
  async annotate(request: AnnotateRequest, actor: MissionActor, signal: AbortSignal): Promise<ReviewAnnotation> {
    const candidate = this.candidate(request.candidateId)
    if (candidate.revision === null) throw new MissionError('the candidate has no recorded revision yet', 'MISSION_CONFLICT')
    const body = request.body.trim()
    if (body.length === 0) throw new MissionError('the comment is empty', 'MISSION_INVALID_ARGUMENT')
    const file = await this.git.fileAt(candidate.worktreePath, candidate.revision, request.path, signal)
    if (file === null) throw new MissionError(`${request.path} does not exist in the candidate`, 'MISSION_INVALID_ARGUMENT')
    let excerpt = ''
    if (request.range !== null) {
      const lines = excerptOf(file.text, request.range)
      if (lines === undefined) throw new MissionError('the range lies outside the file', 'MISSION_INVALID_ARGUMENT')
      excerpt = lines
    }
    const stamp = now()
    const annotation: ReviewAnnotation = {
      id: brandString<AnnotationId>(`ann_${randomUUID()}`),
      missionId: candidate.missionId,
      candidateId: candidate.id,
      path: request.path,
      range: request.range,
      revision: candidate.revision,
      excerpt,
      fingerprint: sha256(excerpt),
      body,
      status: 'draft',
      batchId: null,
      author: actor,
      createdAt: stamp,
      updatedAt: stamp,
      outdatedReason: null,
    }
    await this.store().table('annotations').put(annotation.id, annotation)
    this.changed()
    return annotation
  }

  /**
   * Edit a draft's comment, resolve an annotation, or delete a draft.
   * @param annotationId - the annotation.
   * @param change - new comment text, `resolved`, or `deleted`.
   * @param actor - reviewer.
   * @returns the annotation after the change, or `null` once deleted.
   */
  async updateAnnotation(
    annotationId: AnnotationId,
    change: { readonly body?: string; readonly status?: 'resolved' | 'deleted' },
    actor: MissionActor,
  ): Promise<ReviewAnnotation | null> {
    const table = this.store().table('annotations')
    const annotation = table.get(annotationId)
    if (annotation === undefined) throw new MissionError(`no annotation ${annotationId}`, 'MISSION_NOT_FOUND')
    if (change.status === 'deleted') {
      if (annotation.status !== 'draft') throw new MissionError('only a draft can be deleted', 'MISSION_TRANSITION_REFUSED')
      await table.delete(annotationId)
      this.changed()
      return null
    }
    const body = change.body?.trim()
    if (body !== undefined && (body.length === 0 || annotation.status !== 'draft')) {
      throw new MissionError('only a draft comment can be edited, and not to empty text', 'MISSION_INVALID_ARGUMENT')
    }
    const updated: ReviewAnnotation = {
      ...annotation,
      ...body === undefined ? {} : { body },
      ...change.status === 'resolved' ? { status: 'resolved' as const } : {},
      author: body === undefined ? annotation.author : actor,
      updatedAt: now(),
    }
    await table.put(annotationId, updated)
    this.changed()
    return updated
  }

  /**
   * Send every draft annotation of a candidate to its agent as one revision
   * request. A Session candidate receives it as a prompt; a scripted
   * candidate runs its next revision steps.
   * @param candidateId - the candidate.
   * @param actor - reviewer.
   * @param signal - cancellation of delivery.
   * @returns the batch.
   * @throws {MissionError} `MISSION_INVALID_ARGUMENT` when there is no draft, or the candidate has no agent.
   */
  async submitReview(candidateId: CandidateId, actor: MissionActor, signal: AbortSignal): Promise<ReviewBatch> {
    const candidate = this.candidate(candidateId)
    const mission = this.mission(candidate.missionId)
    this.requireOpen(mission)
    if (candidate.baseline) throw new MissionError('the baseline takes no review', 'MISSION_INVALID_ARGUMENT')
    if (candidate.status === 'running' || candidate.status === 'waiting') {
      throw new MissionError('wait until the candidate agent finishes its current work', 'MISSION_CONFLICT')
    }
    if (candidate.revision === null) throw new MissionError('the candidate has no recorded revision yet', 'MISSION_CONFLICT')
    const drafts = this.annotationsOf(mission.id).filter(annotation => annotation.candidateId === candidateId && annotation.status === 'draft')
    if (drafts.length === 0) throw new MissionError('there is no draft annotation to send', 'MISSION_INVALID_ARGUMENT')
    const instruction = revisionInstruction(mission, candidate, drafts)
    const batch: ReviewBatch = {
      id: brandString<ReviewBatchId>(`rev_${randomUUID()}`),
      missionId: mission.id,
      candidateId,
      annotationIds: drafts.map(annotation => annotation.id),
      revisionBefore: candidate.revision,
      revisionAfter: null,
      instruction,
      deliveredTo: candidate.executor.kind === 'scripted' ? 'script' : 'session',
      sentAt: now(),
      author: actor,
    }
    if (candidate.executor.kind === 'session' && candidate.sessionId === null) {
      throw new MissionError('start the candidate before sending review', 'MISSION_INVALID_ARGUMENT')
    }
    await this.store().table('batches').put(batch.id, batch)
    for (const annotation of drafts) {
      await this.store().table('annotations').put(annotation.id, { ...annotation, status: 'submitted', batchId: batch.id, updatedAt: batch.sentAt })
    }
    await this.promoteToRunning(mission.id, `review sent to ${candidate.label}`, actor)
    const updated = await this.updateCandidate(candidateId, current => ({
      ...current, status: 'running', revisionRequests: current.revisionRequests + 1,
      activity: { ...current.activity, lastActivityAt: now(), lastEvent: `review of ${drafts.length} comments received` },
    }))
    if (candidate.executor.kind === 'scripted') this.launchScript(updated, 'revision')
    else if (candidate.sessionId !== null) await this.prompt(candidate.sessionId, instruction, signal)
    return batch
  }

  // ── Decisions ──────────────────────────────────────────────────────────────

  /**
   * Select the candidate the mission delivers. Only a human may select, and
   * only an eligible candidate unless a written exception is given.
   * @param missionId - the mission.
   * @param candidateId - the candidate.
   * @param actor - who selects.
   * @param exception - written reason to select a candidate that is not eligible.
   * @returns the updated mission.
   */
  async select(missionId: MissionId, candidateId: CandidateId, actor: MissionActor, exception: string | null): Promise<EngineeringMission> {
    if (actor.kind !== 'human') throw new MissionError('only a human can select a candidate', 'MISSION_TRANSITION_REFUSED')
    return await this.exclusive(missionId, async () => {
      const mission = this.mission(missionId)
      this.requireOpen(mission)
      const candidate = this.candidate(candidateId)
      if (candidate.missionId !== missionId || candidate.baseline) {
        throw new MissionError('select one of this mission\'s solution candidates', 'MISSION_INVALID_ARGUMENT')
      }
      const verdict = this.verdict(mission, candidate)
      const written = exception?.trim() || null
      if (verdict.eligibility !== 'eligible' && written === null) {
        throw new MissionError(`${candidate.label} is ${verdict.eligibility}: ${verdict.reasons.map(reason => reason.message).join('; ')}`, 'MISSION_TRANSITION_REFUSED')
      }
      for (const other of this.candidatesOf(missionId)) {
        if (other.status === 'selected' && other.id !== candidateId) await this.updateCandidate(other.id, current => ({ ...current, status: 'idle' }))
      }
      await this.updateCandidate(candidateId, current => ({ ...current, status: 'selected' }))
      const updated = await this.writeMission({
        ...mission,
        selectedCandidateId: candidateId,
        completionException: written ?? mission.completionException,
        history: [...mission.history, {
          from: mission.status, to: mission.status, at: now(), actor,
          reason: written === null ? `selected ${candidate.label}` : `selected ${candidate.label} by exception: ${written}`,
          revision: mission.revision + 1,
        }],
      })
      await this.resolveAttention(item => item.missionId === missionId && item.kind === 'review-requested', `${candidate.label} was selected`, actor)
      return updated
    })
  }

  /**
   * Reject a candidate: its agent stops and it leaves the comparison's selection.
   * @param candidateId - the candidate.
   * @param reason - why.
   * @param actor - who.
   * @returns the rejected candidate.
   */
  async reject(candidateId: CandidateId, reason: string, actor: MissionActor): Promise<SolutionCandidate> {
    const candidate = this.candidate(candidateId)
    if (candidate.baseline) throw new MissionError('the baseline cannot be rejected', 'MISSION_INVALID_ARGUMENT')
    await this.stopWork(candidateId)
    const updated = await this.updateCandidate(candidateId, current => ({
      ...current, status: 'rejected', activity: { ...current.activity, currentTool: null, lastActivityAt: now(), lastEvent: `rejected: ${reason}` },
    }))
    const mission = this.mission(candidate.missionId)
    if (mission.selectedCandidateId === candidateId) {
      await this.writeMission({ ...mission, selectedCandidateId: null })
    }
    await this.resolveAttention(item => item.candidateId === candidateId, `${candidate.label} was rejected`, actor)
    await this.reconcile(candidate.missionId)
    return updated
  }

  /**
   * Answer or dismiss an attention item. Items that route to a Session
   * approval or question are decided there; here they can only be opened.
   * @param attentionId - the item.
   * @param answer - chosen option and optional text.
   * @param actor - who answers.
   * @returns the resolved item.
   * @throws {MissionError} `MISSION_TRANSITION_REFUSED` for an item another surface must decide.
   */
  async answer(
    attentionId: AttentionId,
    answer: { readonly optionId: string | null; readonly text?: string },
    actor: MissionActor,
  ): Promise<AttentionItem> {
    const item = this.store().table('attention').get(attentionId)
    if (item === undefined) throw new MissionError(`no attention item ${attentionId}`, 'MISSION_NOT_FOUND')
    if (item.status !== 'open') throw new MissionError('the item is already closed', 'MISSION_CONFLICT')
    const option = answer.optionId === null ? undefined : item.options.find(candidate => candidate.id === answer.optionId)
    if (answer.optionId !== null && option === undefined) throw new MissionError(`unknown option ${answer.optionId}`, 'MISSION_INVALID_ARGUMENT')
    if (option?.mode === 'route' || (option === undefined && this.waiters.has(attentionId))) {
      throw new MissionError('this decision belongs to the candidate Session; open it there', 'MISSION_TRANSITION_REFUSED')
    }
    const evidence = answer.text?.trim() || option?.label || 'dismissed'
    const resolved = await this.closeAttention(item, option === undefined ? 'dismissed' : 'resolved', actor, option?.id ?? null, evidence)
    this.questions.get(attentionId)?.resolve(evidence)
    this.questions.delete(attentionId)
    if (option?.id === 'reject' && item.candidateId !== null) await this.reject(item.candidateId, 'rejected from the Inbox', actor)
    await this.reconcile(item.missionId)
    return resolved
  }

  /**
   * Remove a candidate's checkout. Changes the mission recorded are first
   * committed to the candidate branch, which is kept; changes it did not
   * record are refused unless `preserveUnrecorded` commits them as well.
   * @param candidateId - the candidate.
   * @param options - whether to keep unrecorded changes by committing them.
   * @param actor - who.
   * @param signal - cancellation.
   * @returns the cleaned candidate.
   * @throws {MissionError} `MISSION_CONFLICT` for unrecorded changes.
   */
  async cleanup(
    candidateId: CandidateId,
    options: { readonly preserveUnrecorded: boolean },
    actor: MissionActor,
    signal: AbortSignal,
  ): Promise<SolutionCandidate> {
    const candidate = this.candidate(candidateId)
    if (candidate.status === 'cleaned') return candidate
    if (candidate.status === 'running' || candidate.status === 'waiting') {
      throw new MissionError('stop the candidate agent before cleaning up', 'MISSION_CONFLICT')
    }
    if (await exists(candidate.worktreePath)) {
      const tree = await this.git.snapshot(candidate.worktreePath, signal)
      if (tree !== candidate.revision && !options.preserveUnrecorded) {
        await this.raise(candidate.missionId, {
          kind: 'conflict-detected',
          key: `cleanup:${candidateId}`,
          candidateId,
          sessionId: candidate.sessionId,
          priority: 'high',
          title: `${candidate.label} has changes the mission did not record`,
          detail: `The checkout ${candidate.worktreePath} changed after its last recorded revision.`,
          why: 'Someone may have edited the checkout by hand; removing it without a decision could lose that work.',
          options: [{ id: 'acknowledge', label: 'Keep the checkout', effect: 'Nothing is removed.', reversible: true, mode: 'answer' }],
        })
        throw new MissionError('the checkout has unrecorded changes; clean up with preserveUnrecorded to commit them first', 'MISSION_CONFLICT')
      }
      await this.git.commitAll(candidate.worktreePath, `wish mission: preserve candidate ${candidate.label}`, signal)
      await this.git.removeWorktree(this.mission(candidate.missionId).repositoryRoot, candidate.worktreePath, signal)
    }
    await this.resolveAttention(item => item.candidateId === candidateId, `${candidate.label} was cleaned up`, actor)
    return await this.updateCandidate(candidateId, current => ({
      ...current, status: 'cleaned', activity: { ...current.activity, lastActivityAt: now(), lastEvent: `checkout removed; branch ${current.branch} kept` },
    }))
  }

  /**
   * Commit the selected candidate's recorded changes to its branch so a
   * person can merge it. Nothing is merged, pushed, or published.
   * @param missionId - the mission.
   * @param signal - cancellation.
   * @returns the branch, its commit, and the command a person runs to integrate it.
   */
  async prepareIntegration(missionId: MissionId, signal: AbortSignal): Promise<{ branch: string; commit: string; command: string }> {
    const mission = this.mission(missionId)
    if (mission.selectedCandidateId === null) throw new MissionError('select a candidate first', 'MISSION_TRANSITION_REFUSED')
    const candidate = this.candidate(mission.selectedCandidateId)
    const tree = await this.git.snapshot(candidate.worktreePath, signal)
    if (tree !== candidate.revision) throw new MissionError('the selected checkout changed after its verification; verify it again', 'MISSION_CONFLICT')
    const commit = await this.git.commitAll(candidate.worktreePath, `${mission.title}\n\nSelected candidate: ${candidate.label}`, signal)
    return { branch: candidate.branch, commit, command: `git merge --no-ff ${candidate.branch}` }
  }

  // ── Internals: records ─────────────────────────────────────────────────────

  private store(): Domain<typeof missionDomain> {
    if (this.domain === undefined || this.lifetime.signal.aborted) {
      throw new MissionError('the mission service is not running', 'MISSION_UNAVAILABLE')
    }
    return this.domain
  }

  private mission(missionId: MissionId): EngineeringMission {
    const mission = this.store().table('missions').get(missionId)
    if (mission === undefined) throw new MissionError(`no mission ${missionId}`, 'MISSION_NOT_FOUND')
    return mission
  }

  private candidate(candidateId: CandidateId): SolutionCandidate {
    const candidate = this.store().table('candidates').get(candidateId)
    if (candidate === undefined) throw new MissionError(`no candidate ${candidateId}`, 'MISSION_NOT_FOUND')
    return candidate
  }

  private candidatesOf(missionId: MissionId): SolutionCandidate[] {
    return [...this.store().table('candidates').entries()].map(([, candidate]) => candidate)
      .filter(candidate => candidate.missionId === missionId)
      .sort((left, right) => Number(right.baseline) - Number(left.baseline) || left.createdAt.localeCompare(right.createdAt))
  }

  private runsOf(missionId: MissionId): VerificationRun[] {
    return [...this.store().table('runs').entries()].map(([, run]) => run)
      .filter(run => run.missionId === missionId).sort((left, right) => left.startedAt.localeCompare(right.startedAt))
  }

  private annotationsOf(missionId: MissionId): ReviewAnnotation[] {
    return [...this.store().table('annotations').entries()].map(([, annotation]) => annotation)
      .filter(annotation => annotation.missionId === missionId).sort((left, right) => left.createdAt.localeCompare(right.createdAt))
  }

  private attentionOf(missionId: MissionId): AttentionItem[] {
    return [...this.store().table('attention').entries()].map(([, item]) => item)
      .filter(item => item.missionId === missionId).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
  }

  private changed(): void {
    this.version++
    for (const notify of [...this.followers]) notify()
  }

  private async exclusive<T>(missionId: MissionId, body: () => Promise<T>): Promise<T> {
    const previous = this.chains.get(missionId) ?? Promise.resolve()
    const next = previous.then(body, body)
    const settled = next.then(() => undefined, () => undefined)
    this.chains.set(missionId, settled)
    try {
      return await next
    } finally {
      if (this.chains.get(missionId) === settled) this.chains.delete(missionId)
    }
  }

  private async writeMission(mission: EngineeringMission): Promise<EngineeringMission> {
    const updated = { ...mission, revision: mission.revision + 1, updatedAt: now() }
    await this.store().table('missions').put(updated.id, updated)
    this.changed()
    return updated
  }

  private async writeTransition(
    mission: EngineeringMission,
    to: MissionStatus,
    actor: MissionActor,
    reason: string,
    fields: Partial<Pick<EngineeringMission, 'completionException'>> = {},
  ): Promise<EngineeringMission> {
    return await this.writeMission({
      ...mission,
      ...fields,
      status: to,
      history: [...mission.history, { from: mission.status, to, at: now(), actor, reason, revision: mission.revision + 1 }],
    })
  }

  private async putCandidate(candidate: SolutionCandidate): Promise<void> {
    await this.store().table('candidates').put(candidate.id, candidate)
    if (candidate.sessionId !== null) this.sessionCandidates.set(candidate.sessionId, candidate.id)
    this.changed()
  }

  private async updateCandidate(
    candidateId: CandidateId,
    change: (current: SolutionCandidate) => SolutionCandidate,
  ): Promise<SolutionCandidate> {
    const next = { ...change(this.candidate(candidateId)), updatedAt: now() }
    await this.putCandidate(next)
    return next
  }

  private requireOpen(mission: EngineeringMission): void {
    if (CLOSED_STATUSES.includes(mission.status)) {
      throw new MissionError(`the mission is ${mission.status}`, 'MISSION_TRANSITION_REFUSED')
    }
  }

  private verdict(mission: EngineeringMission, candidate: SolutionCandidate): ReturnType<typeof evaluateEligibility> {
    const runs = this.runsOf(mission.id)
    const baseline = this.candidatesOf(mission.id).find(other => other.baseline)
    const baselineRun = baseline === undefined ? undefined : latestRun(runs, baseline.id)
    return evaluateEligibility(mission, candidate, latestRun(runs, candidate.id), baselineRun)
  }

  private selectionEligible(mission: EngineeringMission): boolean {
    if (mission.selectedCandidateId === null) return false
    const candidate = this.store().table('candidates').get(mission.selectedCandidateId)
    return candidate !== undefined && this.verdict(mission, candidate).eligibility === 'eligible'
  }

  /** Move a mission that is not yet active into `running` when work begins. */
  private async promoteToRunning(missionId: MissionId, reason: string, actor: MissionActor): Promise<void> {
    await this.exclusive(missionId, async () => {
      let mission = this.mission(missionId)
      if (mission.status === 'draft' || mission.status === 'planning') mission = await this.writeTransition(mission, 'ready', actor, reason)
      if (mission.status === 'ready' || mission.status === 'blocked') await this.writeTransition(mission, 'running', actor, reason)
    })
  }

  /** Re-derive an active mission's status from its live facts and record a change. */
  private async reconcile(missionId: MissionId): Promise<void> {
    await this.exclusive(missionId, async () => {
      const mission = this.store().table('missions').get(missionId)
      if (mission === undefined || !ACTIVE_STATUSES.includes(mission.status)) return
      const candidates = this.candidatesOf(missionId).filter(candidate => !candidate.baseline)
      const open = this.attentionOf(missionId).filter(item => item.status === 'open')
      const runs = this.runsOf(missionId)
      const derived = derivedActiveStatus({
        verifying: runs.some(run => run.status === 'running'),
        openApprovals: open.filter(item => item.kind === 'approval-requested').length,
        openClarifications: open.filter(item => item.kind === 'clarification-required').length,
        runningAgents: candidates.filter(candidate => candidate.status === 'running' || candidate.status === 'waiting').length,
        reviewable: candidates.filter(candidate => latestRun(runs, candidate.id) !== undefined).length,
      })
      if (derived !== mission.status) await this.writeTransition(mission, derived, SYSTEM, 'reconciled from candidate, Inbox, and verification state')
    })
  }

  // ── Internals: attention ───────────────────────────────────────────────────

  /**
   * Open an attention item, or count a repeat of an open item with the same key.
   * @returns the stored item.
   */
  private async raise(
    missionId: MissionId,
    fields: Pick<AttentionItem, 'kind' | 'key' | 'candidateId' | 'sessionId' | 'priority' | 'title' | 'detail' | 'why' | 'options'>,
  ): Promise<AttentionItem> {
    const table = this.store().table('attention')
    const existing = [...table.entries()].map(([, item]) => item)
      .find(item => item.missionId === missionId && item.key === fields.key && item.status === 'open')
    const stamp = now()
    const item: AttentionItem = existing === undefined
      ? {
        ...fields,
        id: brandString<AttentionId>(`att_${randomUUID()}`),
        missionId,
        status: 'open',
        occurrences: 1,
        createdAt: stamp,
        updatedAt: stamp,
        resolution: null,
      }
      : { ...existing, ...fields, occurrences: existing.occurrences + 1, updatedAt: stamp }
    await table.put(item.id, item)
    this.changed()
    return item
  }

  private async closeAttention(
    item: AttentionItem,
    status: 'resolved' | 'dismissed',
    by: MissionActor,
    optionId: string | null,
    evidence: string,
  ): Promise<AttentionItem> {
    const stamp = now()
    const closed: AttentionItem = { ...item, status, updatedAt: stamp, resolution: { at: stamp, by, optionId, evidence } }
    await this.store().table('attention').put(item.id, closed)
    this.changed()
    return closed
  }

  /** Close every open item that matches because its condition no longer holds. */
  private async resolveAttention(match: (item: AttentionItem) => boolean, evidence: string, by: MissionActor = SYSTEM): Promise<void> {
    for (const [, item] of [...this.store().table('attention').entries()]) {
      if (item.status !== 'open' || !match(item) || this.waiters.has(item.id)) continue
      await this.closeAttention(item, 'resolved', by, null, evidence)
      this.questions.get(item.id)?.resolve(evidence)
      this.questions.delete(item.id)
    }
  }

  /**
   * Observe one approval or question waterfall of a candidate Session. The
   * item stays open while the request waits and closes when any answerer
   * settles it; the outcome comes only from the existing answerers.
   */
  private async observeRequest<T>(
    sessionId: SessionId,
    kind: Extract<AttentionKind, 'approval-requested' | 'clarification-required'>,
    text: { readonly title: string; readonly detail: string; readonly key: string },
    next: () => Promise<T>,
  ): Promise<T> {
    const candidateId = this.sessionCandidates.get(sessionId)
    const candidate = candidateId === undefined || this.domain === undefined ? undefined : this.domain.table('candidates').get(candidateId)
    if (candidate === undefined) return await next()
    const options: AttentionOption[] = [{
      id: 'open-session',
      label: 'Open the candidate Session',
      effect: kind === 'approval-requested'
        ? 'Shows the pending approval where the existing permission policy decides it.'
        : 'Shows the question in the Session, where the answer is given.',
      reversible: true,
      mode: 'route',
    }]
    const item = await this.raise(candidate.missionId, {
      kind,
      key: `${text.key}:${candidate.id}`,
      candidateId: candidate.id,
      sessionId,
      priority: 'high',
      title: `${candidate.label}: ${text.title}`,
      detail: text.detail,
      why: kind === 'approval-requested'
        ? 'The agent cannot continue until a person allows or rejects this operation.'
        : 'The agent found an ambiguity only a person can resolve.',
      options,
    })
    this.waiters.set(item.id, { settle: () => undefined })
    await this.updateCandidate(candidate.id, current => ({ ...current, status: 'waiting', activity: { ...current.activity, lastActivityAt: now(), lastEvent: kind } }))
    await this.reconcile(candidate.missionId)
    let outcome = 'settled'
    try {
      const result = await next()
      outcome = typeof result === 'string' ? result : 'answered'
      return result
    } finally {
      this.waiters.delete(item.id)
      const current = this.domain?.table('attention').get(item.id)
      if (current !== undefined && current.status === 'open' && !this.lifetime.signal.aborted) {
        await this.closeAttention(current, 'resolved', SYSTEM, null, `the request was ${outcome} in the Session`)
        await this.updateCandidate(candidate.id, latest => latest.status === 'waiting' ? { ...latest, status: 'running' } : latest)
        await this.reconcile(candidate.missionId)
      }
    }
  }

  // ── Internals: Sessions ────────────────────────────────────────────────────

  private async prompt(sessionId: SessionId, text: string, signal: AbortSignal): Promise<void> {
    const controller = this.ctx.get('sessionController')
    if (controller === undefined) throw new MissionError('the Session controller is not loaded', 'MISSION_UNAVAILABLE')
    await controller.prompt({
      requestId: brandString<SessionRequestId>(randomUUID()),
      sessionId,
      mode: 'queue',
      content: [{ type: 'text', text }],
    }, signal)
  }

  private observeSessionEvent(session: Session, event: SessionEvent): void {
    const candidateId = this.sessionCandidates.get(session.id)
    if (candidateId === undefined || this.domain === undefined || this.lifetime.signal.aborted) return
    const candidate = this.domain.table('candidates').get(candidateId)
    if (candidate === undefined) return
    let change: Partial<SolutionCandidate['activity']> | undefined
    let status: SolutionCandidate['status'] | undefined
    switch (event.type) {
      case 'turn/start':
        change = { lastEvent: 'turn started', turns: candidate.activity.turns + 1 }
        status = candidate.status === 'waiting' ? 'waiting' : 'running'
        break
      case 'turn/end':
        change = { lastEvent: 'turn ended', currentTool: null }
        status = 'idle'
        break
      case 'tool/call':
        change = { lastEvent: `tool: ${event.data.name}`, currentTool: event.data.name }
        break
      case 'tool/result':
        change = { currentTool: null }
        break
      case 'assistant/message':
        change = { lastEvent: 'assistant replied' }
        break
      default:
        return
    }
    if (['selected', 'rejected', 'cleaned', 'cancelled'].includes(candidate.status)) status = undefined
    const activity = { ...candidate.activity, ...change, lastActivityAt: now() }
    const settled = status === 'idle' ? this.recordSettledRevision(candidateId, this.lifetime.signal) : Promise.resolve()
    void settled
      .then(async () => await this.updateCandidate(candidateId, current => ({
        ...current, activity, ...status === undefined ? {} : { status },
      })))
      .then(async () => {
        if (status === 'idle') await this.afterAgentSettled(candidateId)
        else await this.reconcile(candidate.missionId)
      })
      .catch((error: unknown) => { this.ctx.logger.warn(`missions: recording Session activity failed: ${errorMessage(error)}`) })
  }

  /** Snapshot a candidate whose agent finished, and record it as the result of each review batch it answered. */
  private async recordSettledRevision(candidateId: CandidateId, signal: AbortSignal): Promise<SolutionCandidate> {
    const candidate = await this.refresh(candidateId, signal)
    for (const [, batch] of [...this.store().table('batches').entries()]) {
      const revised = candidate.revision !== null && batch.revisionBefore !== candidate.revision
      if (batch.candidateId === candidateId && batch.revisionAfter === null && revised) {
        await this.store().table('batches').put(batch.id, { ...batch, revisionAfter: candidate.revision })
        this.changed()
      }
    }
    return candidate
  }

  /** Snapshot a candidate whose agent finished and announce it when it has changes. */
  private async afterAgentSettled(candidateId: CandidateId): Promise<void> {
    const candidate = await this.recordSettledRevision(candidateId, this.lifetime.signal)
    if (candidate.changedFiles.length > 0) {
      await this.raise(candidate.missionId, {
        kind: 'candidate-ready',
        key: `ready:${candidateId}`,
        candidateId,
        sessionId: candidate.sessionId,
        priority: 'normal',
        title: `${candidate.label} is ready for verification`,
        detail: `${candidate.changedFiles.length} files changed since the mission base.`,
        why: 'Its result is not trusted until the Host verifies it with the mission checks.',
        options: [
          { id: 'verify', label: 'Verify now', effect: 'Runs every acceptance check in this candidate\'s checkout.', reversible: true, mode: 'route' },
          { id: 'acknowledge', label: 'Later', effect: 'Closes this notice.', reversible: true, mode: 'answer' },
        ],
      })
    }
    await this.reconcile(candidate.missionId)
  }

  private async stopWork(candidateId: CandidateId): Promise<void> {
    const work = this.running.get(candidateId)
    if (work === undefined) return
    work.controller.abort(new MissionError('the candidate was stopped', 'MISSION_UNAVAILABLE'))
    for (const [id, question] of [...this.questions]) {
      const item = this.store().table('attention').get(id)
      if (item?.candidateId === candidateId) question.resolve('')
    }
    await work.done
  }

  // ── Internals: scripted agents ─────────────────────────────────────────────

  private launchScript(candidate: SolutionCandidate, phase: 'steps' | 'revision'): void {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, this.lifetime.signal])
    const done = this.runScript(candidate, phase, signal)
      .catch(async (error: unknown) => {
        if (this.lifetime.signal.aborted) return
        await this.updateCandidate(candidate.id, current => ({
          ...current,
          status: signal.aborted ? current.status : 'failed',
          error: signal.aborted ? current.error : errorMessage(error),
          activity: { ...current.activity, currentTool: null, lastActivityAt: now(), lastEvent: signal.aborted ? 'stopped' : 'script failed' },
        }))
        await this.reconcile(candidate.missionId)
      })
      .finally(() => { this.running.delete(candidate.id) })
    this.running.set(candidate.id, { controller, done })
  }

  private async runScript(candidate: SolutionCandidate, phase: 'steps' | 'revision', signal: AbortSignal): Promise<void> {
    if (candidate.executor.kind !== 'scripted') return
    const script = await this.loadScript(candidate.worktreePath, candidate.executor.script)
    let steps: readonly ScriptStep[] = script.steps
    if (phase === 'revision') {
      steps = script.revisions?.[candidate.revisionRequests - 1] ?? [{ kind: 'say', text: 'This script has no revision for this review.' }]
    }
    for (const step of steps) {
      signal.throwIfAborted()
      if (this.config.scriptStepDelayMs > 0) await delay(this.config.scriptStepDelayMs, signal)
      await this.runStep(candidate, step, signal)
    }
    signal.throwIfAborted()
    // Record the result before the candidate reads as idle, so idle never shows a stale revision.
    await this.recordSettledRevision(candidate.id, signal)
    await this.updateCandidate(candidate.id, current => ({
      ...current, status: 'idle', activity: { ...current.activity, currentTool: null, lastActivityAt: now(), lastEvent: 'script finished' },
    }))
    await this.afterAgentSettled(candidate.id)
  }

  private async runStep(candidate: SolutionCandidate, step: ScriptStep, signal: AbortSignal): Promise<void> {
    switch (step.kind) {
      case 'say':
        await this.activity(candidate.id, step.text, null)
        return
      case 'ask': {
        const item = await this.raise(candidate.missionId, {
          kind: 'clarification-required',
          key: `script-question:${candidate.id}:${sha256(step.question).slice(0, 12)}`,
          candidateId: candidate.id,
          sessionId: null,
          priority: 'high',
          title: `${candidate.label}: ${step.question}`,
          detail: step.question,
          why: 'The candidate cannot choose between these readings of the requirements without a person.',
          options: step.options.map((label, index) => ({
            id: `option-${index + 1}`, label, effect: `Continues the candidate with "${label}".`, reversible: false, mode: 'answer' as const,
          })),
        })
        // Registered before the next await so an answer that arrives while the status is written still reaches the script.
        const answered = new Promise<string>((resolveAnswer) => {
          this.questions.set(item.id, { resolve: resolveAnswer })
          signal.addEventListener('abort', () => { resolveAnswer('') }, { once: true })
        })
        await this.updateCandidate(candidate.id, current => ({ ...current, status: 'waiting', activity: { ...current.activity, lastActivityAt: now(), lastEvent: 'asked a question' } }))
        await this.reconcile(candidate.missionId)
        const answer = await answered
        signal.throwIfAborted()
        await this.updateCandidate(candidate.id, current => ({ ...current, status: 'running' }))
        await this.activity(candidate.id, `answer received: ${answer}`, null)
        return
      }
      case 'edit': {
        const path = await this.insideCheckout(candidate.worktreePath, step.path)
        const text = await readFile(path, 'utf8')
        const count = text.split(step.find).length - 1
        if (count !== 1) throw new MissionError(`script edit of ${step.path} expected one match, found ${count}`, 'MISSION_CONFLICT')
        await this.activity(candidate.id, `editing ${step.path}`, 'edit')
        await writeFile(path, text.replace(step.find, () => step.replace), 'utf8')
        return
      }
      case 'write': {
        const path = await this.insideCheckout(candidate.worktreePath, step.path)
        await this.activity(candidate.id, `writing ${step.path}`, 'write')
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, step.content, 'utf8')
        return
      }
    }
  }

  private async activity(candidateId: CandidateId, lastEvent: string, currentTool: string | null): Promise<void> {
    await this.updateCandidate(candidateId, current => ({
      ...current, activity: { ...current.activity, lastEvent, currentTool, lastActivityAt: now() },
    }))
  }

  private async loadScript(worktree: string, name: string): Promise<ScriptedAgent> {
    const path = await this.insideCheckout(worktree, `.wish/agents/${name}.json`)
    let parsed: unknown
    try {
      parsed = JSON.parse(await readFile(path, 'utf8'))
    } catch (error) {
      throw new MissionError(`cannot read scripted agent ${name}: ${errorMessage(error)}`, 'MISSION_INVALID_ARGUMENT', { cause: error })
    }
    const result = scriptedAgentSchema.safeParse(parsed)
    if (!result.success) throw new MissionError(`scripted agent ${name} is invalid: ${result.error.message}`, 'MISSION_INVALID_ARGUMENT')
    return result.data
  }

  /** Resolve a relative path inside a checkout, refusing escapes through `..` or symbolic links. */
  private async insideCheckout(worktree: string, path: string): Promise<string> {
    const root = await realpath(worktree)
    const target = resolve(root, path)
    let parent = dirname(target)
    while (!(await exists(parent))) parent = dirname(parent)
    const real = await realpath(parent)
    if ((real !== root && !real.startsWith(root + sep)) || relative(root, target).startsWith('..')) {
      throw new MissionError(`${path} leaves the candidate checkout`, 'MISSION_INVALID_ARGUMENT')
    }
    return target
  }

  // ── Internals: verification ────────────────────────────────────────────────

  private async verifyOne(
    mission: EngineeringMission,
    candidateId: CandidateId,
    environment: RunEnvironment,
    actor: MissionActor,
    signal: AbortSignal,
  ): Promise<VerificationRun> {
    const candidate = await this.refresh(candidateId, signal)
    const revision = candidate.revision as string
    let run: VerificationRun = {
      id: brandString<VerificationRunId>(`run_${randomUUID()}`),
      missionId: mission.id,
      candidateId,
      baseCommit: mission.baseCommit,
      revision,
      status: 'running',
      startedAt: now(),
      finishedAt: null,
      environment,
      results: [],
      requestedBy: actor,
    }
    await this.store().table('runs').put(run.id, run)
    this.changed()
    await this.reconcile(mission.id)
    const results: CheckResult[] = []
    try {
      for (const criterion of mission.acceptanceCriteria) {
        results.push(await this.runCheck(criterion, candidate.worktreePath, signal))
        run = { ...run, results: [...results] }
        await this.store().table('runs').put(run.id, run)
        this.changed()
      }
      run = { ...run, status: 'completed', finishedAt: now() }
    } catch (error) {
      run = { ...run, status: 'interrupted', finishedAt: now() }
      await this.store().table('runs').put(run.id, run)
      this.changed()
      throw error
    }
    await this.store().table('runs').put(run.id, run)
    this.changed()
    const after = await this.git.snapshot(candidate.worktreePath, signal)
    if (after !== revision) {
      await this.raise(mission.id, {
        kind: 'conflict-detected',
        key: `changed-during-verification:${candidateId}`,
        candidateId,
        sessionId: candidate.sessionId,
        priority: 'high',
        title: `${candidate.label} changed while it was being verified`,
        detail: 'The evidence describes the revision before the change and is stale for the current checkout.',
        why: 'Selecting on evidence from another revision would accept untested code.',
        options: [{ id: 'acknowledge', label: 'Acknowledge', effect: 'Closes this notice; verify again to refresh the evidence.', reversible: true, mode: 'answer' }],
      })
      await this.refresh(candidateId, signal)
    }
    return run
  }

  private async runCheck(criterion: AcceptanceCriterion, cwd: string, signal: AbortSignal): Promise<CheckResult> {
    const blank = { exitCode: null, signal: null, durationMs: 0, outputDigest: null, outputTail: '', metrics: {} }
    if (criterion.kind === 'manual' || criterion.check === undefined) {
      return { ...blank, criterionId: criterion.id, status: 'not-run', note: 'requires a human attestation' }
    }
    const argv = criterion.check.argv as readonly [string, ...string[]]
    try {
      const outcome = await runProcess(this.ctx, argv, cwd, {
        timeoutMs: criterion.check.timeoutMs,
        maxBytes: this.config.checkOutputBytes,
        graceMs: this.config.graceMs,
      }, signal)
      const combined = `${outcome.stdout}${outcome.stderr.length > 0 ? `\n${outcome.stderr}` : ''}`
      let status: CheckResult['status'] = outcome.exitCode === 0 ? 'passed' : 'failed'
      let note: string | null = outcome.truncated ? 'output exceeded the collection bound; the digest covers the retained tail' : null
      if (outcome.timedOut) {
        status = 'inconclusive'
        note = `exceeded ${criterion.check.timeoutMs}ms`
      }
      return {
        criterionId: criterion.id,
        status,
        exitCode: outcome.exitCode,
        signal: outcome.signal,
        durationMs: outcome.durationMs,
        outputDigest: sha256(`${outcome.stdout}\0${outcome.stderr}`),
        outputTail: combined.slice(-TAIL_BYTES),
        metrics: parseMetrics(outcome.stdout),
        note,
      }
    } catch (error) {
      signal.throwIfAborted()
      return { ...blank, criterionId: criterion.id, status: 'blocked', note: errorMessage(error) }
    }
  }

  private async afterVerification(missionId: MissionId): Promise<void> {
    const mission = this.mission(missionId)
    let eligible = 0
    for (const candidate of this.candidatesOf(missionId).filter(other => !other.baseline && other.status !== 'cleaned')) {
      const verdict = this.verdict(mission, candidate)
      await this.resolveAttention(item => item.candidateId === candidate.id && item.kind === 'candidate-ready', 'verification ran')
      if (verdict.eligibility === 'eligible') {
        eligible++
        await this.resolveAttention(item => item.candidateId === candidate.id && item.kind === 'verification-failed', 'a newer verification passed')
      } else if (verdict.eligibility === 'ineligible' && candidate.status !== 'rejected') {
        await this.raise(missionId, {
          kind: 'verification-failed',
          key: `verification-failed:${candidate.id}`,
          candidateId: candidate.id,
          sessionId: candidate.sessionId,
          priority: 'high',
          title: `${candidate.label} failed a mandatory check`,
          detail: verdict.reasons.filter(reason => reason.code !== 'satisfied').map(reason => reason.message).join('\n'),
          why: 'An ineligible candidate cannot be selected; a person decides whether to request a revision or reject it.',
          options: [
            { id: 'review', label: 'Review and request a revision', effect: 'Opens the candidate\'s changes to annotate them.', reversible: true, mode: 'route' },
            { id: 'reject', label: 'Reject the candidate', effect: 'Stops its agent and removes it from selection; its checkout stays until cleanup.', reversible: false, mode: 'answer' },
          ],
        })
      }
    }
    if (eligible > 0 && mission.selectedCandidateId === null) {
      await this.raise(missionId, {
        kind: 'review-requested',
        key: `review:${missionId}`,
        candidateId: null,
        sessionId: null,
        priority: 'normal',
        title: `${eligible} candidate${eligible === 1 ? ' is' : 's are'} eligible for selection`,
        detail: 'Every required check passed and every hard constraint holds on current evidence.',
        why: 'Only a person selects the solution the mission delivers.',
        options: [{ id: 'compare', label: 'Compare candidates', effect: 'Opens the side-by-side comparison.', reversible: true, mode: 'route' }],
      })
    }
    await this.reconcile(missionId)
  }

  private async environment(cwd: string, signal: AbortSignal): Promise<RunEnvironment> {
    return {
      platform: process.platform,
      arch: process.arch,
      node: process.version,
      git: await this.git.version(cwd, signal),
      hostDigest: sha256(hostname()).slice(0, 16),
    }
  }

  // ── Internals: review anchoring and restart ────────────────────────────────

  private async reanchorAnnotations(candidate: SolutionCandidate, signal: AbortSignal): Promise<void> {
    if (candidate.revision === null) return
    for (const annotation of this.annotationsOf(candidate.missionId)) {
      if (annotation.candidateId !== candidate.id || annotation.revision === candidate.revision) continue
      if (annotation.status === 'resolved') continue
      const file = await this.git.fileAt(candidate.worktreePath, candidate.revision, annotation.path, signal)
      const outcome = reanchor(annotation, file?.text ?? null)
      let updated: ReviewAnnotation
      switch (outcome.kind) {
        case 'unchanged':
          updated = { ...annotation, revision: candidate.revision }
          break
        case 'moved':
          updated = { ...annotation, revision: candidate.revision, range: outcome.range }
          break
        case 'outdated':
          updated = { ...annotation, status: 'outdated', outdatedReason: outcome.reason }
          break
      }
      await this.store().table('annotations').put(annotation.id, { ...updated, updatedAt: now() })
    }
    this.changed()
  }

  /** Restore consistent state after the Host restarted: nothing that was in flight is still running. */
  private async reconcileAfterStart(): Promise<void> {
    const domain = this.store()
    for (const [, run] of [...domain.table('runs').entries()]) {
      if (run.status === 'running') await domain.table('runs').put(run.id, { ...run, status: 'interrupted', finishedAt: now() })
    }
    for (const [, candidate] of [...domain.table('candidates').entries()]) {
      if (candidate.sessionId !== null) this.sessionCandidates.set(candidate.sessionId, candidate.id)
      let next = candidate
      if (candidate.status === 'creating') next = { ...candidate, status: 'failed', error: 'the Host stopped while the checkout was being created' }
      else if (candidate.status === 'running' || candidate.status === 'waiting') {
        next = {
          ...candidate,
          status: 'idle',
          activity: { ...candidate.activity, currentTool: null, lastEvent: 'interrupted when the Host restarted' },
        }
      }
      if (next.status !== 'cleaned' && next.status !== 'failed' && !(await exists(next.worktreePath))) {
        const mission = domain.table('missions').get(next.missionId)
        if (mission !== undefined && !CLOSED_STATUSES.includes(mission.status)) {
          await this.raise(next.missionId, {
            kind: 'environment-unavailable',
            key: `missing-checkout:${next.id}`,
            candidateId: next.id,
            sessionId: next.sessionId,
            priority: 'normal',
            title: `${next.label}'s checkout is missing`,
            detail: `${next.worktreePath} no longer exists; its branch ${next.branch} may still hold committed work.`,
            why: 'The candidate cannot be verified or revised without its checkout.',
            options: [{ id: 'acknowledge', label: 'Acknowledge', effect: 'Closes this notice.', reversible: true, mode: 'answer' }],
          })
        }
      }
      if (next !== candidate) await domain.table('candidates').put(next.id, { ...next, updatedAt: now() })
    }
    for (const [, item] of [...domain.table('attention').entries()]) {
      const live = item.kind === 'approval-requested' || (item.kind === 'clarification-required')
      if (item.status === 'open' && live) {
        await this.closeAttention(item, 'resolved', SYSTEM, null, 'the request ended when the Host restarted')
      }
    }
    for (const [, mission] of [...domain.table('missions').entries()]) await this.reconcile(mission.id)
    this.changed()
  }

  /** Keep candidate checkouts out of the repository's status by ignoring the pool locally. */
  private async ensureIgnored(root: string): Promise<void> {
    const pool = join(root, this.config.worktreeDirectory)
    const ignore = join(pool, '.gitignore')
    await mkdir(pool, { recursive: true })
    if (!(await exists(ignore))) await writeFile(ignore, '*\n', { flag: 'wx' }).catch(() => undefined)
  }
}

function now(): string {
  return new Date().toISOString()
}

function priorityRank(item: AttentionItem): number {
  return item.priority === 'high' ? 0 : item.priority === 'normal' ? 1 : 2
}

function positive(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback
  if (!Number.isSafeInteger(value) || value <= 0) throw new MissionError('budget limits must be positive integers', 'MISSION_INVALID_ARGUMENT')
  return value
}

function slugOf(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'candidate'
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch (error) {
    void error // An inaccessible path is treated as absent.
    return false
  }
}

async function delay(ms: number, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolveDelay, rejectDelay) => {
    const timer = setTimeout(resolveDelay, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      rejectDelay(signal.reason instanceof Error ? signal.reason : new Error('the wait was cancelled', { cause: signal.reason }))
    }, { once: true })
  })
}

function criterionOf(input: NonNullable<CreateMissionRequest['acceptanceCriteria']>[number], index: number, timeoutMs: number): AcceptanceCriterion {
  const title = input.title.trim()
  if (title.length === 0) throw new MissionError('every acceptance criterion needs a title', 'MISSION_INVALID_ARGUMENT')
  const kind = input.kind ?? (input.argv === undefined ? 'manual' : 'check')
  const base = { id: `c${index + 1}`, title, required: input.required ?? true, kind }
  if (kind === 'manual') return base
  const argv = input.argv?.filter(part => part.length > 0) ?? []
  if (argv.length === 0) throw new MissionError(`criterion "${title}" needs a command`, 'MISSION_INVALID_ARGUMENT')
  const metrics = (input.metrics ?? []).map((metric): MetricSpec => {
    if (!/^[a-z][a-z0-9_.-]*$/i.test(metric.name)) throw new MissionError(`metric name ${JSON.stringify(metric.name)} is invalid`, 'MISSION_INVALID_ARGUMENT')
    return {
      name: metric.name,
      ...metric.unit === undefined ? {} : { unit: metric.unit },
      ...metric.higherIsBetter === undefined ? {} : { higherIsBetter: metric.higherIsBetter },
    }
  })
  return { ...base, check: { argv, timeoutMs: positive(input.timeoutMs, timeoutMs), metrics } }
}

function constraintOf(input: NonNullable<CreateMissionRequest['constraints']>[number], index: number): MissionConstraint {
  const title = input.title.trim()
  if (title.length === 0 || !/^[a-z][a-z0-9_.-]*$/i.test(input.metric) || !Number.isFinite(input.value)) {
    throw new MissionError('every constraint needs a title, a metric name, and a finite bound', 'MISSION_INVALID_ARGUMENT')
  }
  return {
    id: `k${index + 1}`,
    title,
    metric: input.metric,
    op: input.op,
    value: input.value,
    hard: input.hard ?? true,
    relativeToBaseline: input.relativeToBaseline ?? false,
  }
}

export default MissionService
