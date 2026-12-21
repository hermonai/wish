/**
 * Host Remote of the Missions page: the mission board and one mission's
 * records as streams, and every mission action. Each call acts as the owner;
 * a non-owner Peer is refused by Remote access because no policy grants it.
 * @module @deepseek-ai/dsh-client-ui-mission
 */
import type { Context } from '@deepseek-ai/cordis'
import { MissionError } from '@deepseek-ai/dsh-mission'
import type {
  AnnotateRequest, AnnotationId, AttentionId, CandidateFileDiff, CandidateId, CreateCandidateRequest, CreateMissionRequest,
  MissionActor, MissionBoard, MissionDetail, MissionId,
} from '@deepseek-ai/dsh-mission/types'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { IntegrationPlan, MissionTransitionRequest } from './types.ts'

export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Remote controller of the Missions page. */
    missionPanel: MissionPanelController
  }
}

/** Remote access admits only the owner, so every call on this page is the owner's. */
const OWNER: MissionActor = { kind: 'human', id: 'owner' }

async function guarded<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    if (error instanceof MissionError) throw new RemoteError('mission/failed', error.message, { reason: error.code }, { cause: error })
    throw error
  }
}

/** Remote face of `ctx.missions` for the Missions page. */
export default class MissionPanelController extends TypertRemoteService {
  static inject = ['missions']

  constructor(ctx: Context) {
    super(ctx, 'missionPanel')
  }

  /**
   * Follow the mission list and the open Inbox.
   * @param signal - Client observation lifetime.
   * @returns the current board, then a board after each change.
   */
  @Remote({ mode: 'stream' })
  async *follow(signal: AbortSignal): AsyncIterable<MissionBoard> {
    yield* this.ctx.missions.follow(signal)
  }

  /**
   * Follow every record of one mission.
   * @param missionId - the mission.
   * @param signal - Client observation lifetime.
   * @returns the mission's detail after each change of the service's records; `null` once it no longer exists.
   */
  @Remote({ mode: 'stream' })
  async *watch(missionId: MissionId, signal: AbortSignal): AsyncIterable<MissionDetail | null> {
    for await (const board of this.ctx.missions.follow(signal)) {
      if (!board.missions.some(mission => mission.id === missionId)) {
        yield null
        continue
      }
      yield this.ctx.missions.detail(missionId)
    }
  }

  /**
   * Create a mission.
   * @param request - objective, repository, criteria, and constraints.
   * @param signal - cancellation of Git reads.
   * @returns the new mission's id.
   */
  @Remote
  async create(request: CreateMissionRequest, signal: AbortSignal): Promise<MissionId> {
    return await guarded(async () => (await this.ctx.missions.create(request, OWNER, signal)).id)
  }

  /**
   * Change a mission's status.
   * @param request - mission, target status, reason, read revision, and completion exception.
   */
  @Remote
  async transition(request: MissionTransitionRequest): Promise<void> {
    await guarded(async () => {
      await this.ctx.missions.transition(request.missionId, request.to, request.reason, OWNER, {
        ...request.expectedRevision === null ? {} : { expectedRevision: request.expectedRevision },
        ...request.exception === null ? {} : { exception: request.exception },
      })
    })
  }

  /**
   * Add a candidate in its own worktree.
   * @param request - label, approach, and executor.
   * @param signal - cancellation of Git commands.
   * @returns the candidate's id.
   */
  @Remote
  async addCandidate(request: CreateCandidateRequest, signal: AbortSignal): Promise<CandidateId> {
    return await guarded(async () => (await this.ctx.missions.createCandidate(request, OWNER, signal)).id)
  }

  /**
   * Start a candidate's agent.
   * @param candidateId - the candidate.
   * @param signal - cancellation of the start.
   */
  @Remote
  async start(candidateId: CandidateId, signal: AbortSignal): Promise<void> {
    await guarded(async () => { await this.ctx.missions.start(candidateId, OWNER, signal) })
  }

  /**
   * Send an instruction to a Session candidate.
   * @param candidateId - the candidate.
   * @param text - the instruction.
   * @param signal - cancellation.
   */
  @Remote
  async instruct(candidateId: CandidateId, text: string, signal: AbortSignal): Promise<void> {
    await guarded(async () => { await this.ctx.missions.instruct(candidateId, text, signal) })
  }

  /**
   * Stop a candidate's agent; its checkout stays.
   * @param candidateId - the candidate.
   */
  @Remote
  async cancel(candidateId: CandidateId): Promise<void> {
    await guarded(async () => { await this.ctx.missions.cancel(candidateId) })
  }

  /**
   * Verify candidates, the baseline first.
   * @param missionId - the mission.
   * @param candidateIds - candidates to verify; every one when `null`.
   * @param signal - cancellation; the run is then recorded as interrupted.
   * @returns how many runs completed.
   */
  @Remote
  async verify(missionId: MissionId, candidateIds: CandidateId[] | null, signal: AbortSignal): Promise<number> {
    return await guarded(async () => (await this.ctx.missions.verify(missionId, candidateIds, OWNER, signal)).length)
  }

  /**
   * Base and candidate text of one changed file.
   * @param candidateId - the candidate.
   * @param path - repository-relative path.
   * @param signal - cancellation.
   * @returns both texts at the recorded revision.
   */
  @Remote
  async fileDiff(candidateId: CandidateId, path: string, signal: AbortSignal): Promise<CandidateFileDiff> {
    return await guarded(async () => await this.ctx.missions.fileDiff(candidateId, path, signal))
  }

  /**
   * Draft a review comment on lines of a candidate file.
   * @param request - candidate, path, range, and comment.
   * @param signal - cancellation.
   * @returns the draft's id.
   */
  @Remote
  async annotate(request: AnnotateRequest, signal: AbortSignal): Promise<AnnotationId> {
    return await guarded(async () => (await this.ctx.missions.annotate(request, OWNER, signal)).id)
  }

  /**
   * Delete a draft comment or mark a comment resolved.
   * @param annotationId - the comment.
   * @param change - `deleted` or `resolved`.
   */
  @Remote
  async settleAnnotation(annotationId: AnnotationId, change: 'deleted' | 'resolved'): Promise<void> {
    await guarded(async () => { await this.ctx.missions.updateAnnotation(annotationId, { status: change }, OWNER) })
  }

  /**
   * Send a candidate's draft comments to its agent as one revision request.
   * @param candidateId - the candidate.
   * @param signal - cancellation of delivery.
   */
  @Remote
  async submitReview(candidateId: CandidateId, signal: AbortSignal): Promise<void> {
    await guarded(async () => { await this.ctx.missions.submitReview(candidateId, OWNER, signal) })
  }

  /**
   * Select the candidate the mission delivers.
   * @param missionId - the mission.
   * @param candidateId - the candidate.
   * @param exception - written reason to select a candidate that is not eligible, or `null`.
   */
  @Remote
  async select(missionId: MissionId, candidateId: CandidateId, exception: string | null): Promise<void> {
    await guarded(async () => { await this.ctx.missions.select(missionId, candidateId, OWNER, exception) })
  }

  /**
   * Reject a candidate.
   * @param candidateId - the candidate.
   * @param reason - why.
   */
  @Remote
  async reject(candidateId: CandidateId, reason: string): Promise<void> {
    await guarded(async () => { await this.ctx.missions.reject(candidateId, reason, OWNER) })
  }

  /**
   * Answer or dismiss an Inbox item.
   * @param attentionId - the item.
   * @param optionId - the chosen option, or `null` to dismiss.
   */
  @Remote
  async answer(attentionId: AttentionId, optionId: string | null): Promise<void> {
    await guarded(async () => { await this.ctx.missions.answer(attentionId, { optionId }, OWNER) })
  }

  /**
   * Remove a candidate's checkout and keep its branch.
   * @param candidateId - the candidate.
   * @param preserveUnrecorded - commit changes the mission did not record instead of refusing.
   * @param signal - cancellation.
   */
  @Remote
  async cleanup(candidateId: CandidateId, preserveUnrecorded: boolean, signal: AbortSignal): Promise<void> {
    await guarded(async () => { await this.ctx.missions.cleanup(candidateId, { preserveUnrecorded }, OWNER, signal) })
  }

  /**
   * Commit the selected candidate to its branch for a person to merge. Nothing is merged or pushed.
   * @param missionId - the mission.
   * @param signal - cancellation.
   * @returns the branch, its commit, and the merge command.
   */
  @Remote
  async prepareIntegration(missionId: MissionId, signal: AbortSignal): Promise<IntegrationPlan> {
    return await guarded(async () => await this.ctx.missions.prepareIntegration(missionId, signal))
  }
}
