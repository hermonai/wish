# Missions

English | [中文](missions.zh.md)

Wish has two kinds of missions, and they share no records. Engineering missions belong to this Host: `missions` keeps the durable records and runs the candidates, and `missionPanel` is the Host Remote behind the Missions page. Industry missions belong to a MapleAI installation: `uaipPanel` is the Host Remote behind the Agents page, and it keeps nothing.

## Engineering missions

An engineering mission states an objective, a repository, a base commit and acceptance checks. Each candidate works in its own Git worktree, and the Host verifies candidates itself. Only a person selects a candidate and completes a mission; nothing is merged, pushed or published. The [mission package](../../packages/experimental/mission/README.md) owns the record types, the verification states and the cleanup rules. The [Missions page](../../packages/experimental/client-ui-mission/README.md) owns what the browser shows.

## Industry missions

An industry mission is a request to an industry agent that runs under MapleAI's authority. The [Agents page](../../packages/experimental/client-ui-uaip/README.md) speaks UAIP 1 to a gateway on the loopback interface and verifies every signed receipt, approval and note before showing it. The page can request, stop and annotate a mission. It can approve one only when its own access file holds that right, and never one that it requested itself. A mission whose policy this client does not know is refused, because the client cannot describe what its approval would allow.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxmissionpanel--missionpanelcontroller"></a>

### `ctx.missionPanel` — `MissionPanelController`

Remote face of `ctx.missions` for the Missions page.

```ts cordis-catalog
/**
 * Follow the mission list and the open Inbox.
 * @param signal - Client observation lifetime.
 * @returns the current board, then a board after each change.
 */
@Remote({ mode: 'stream' }) async *follow(signal: AbortSignal): AsyncIterable<MissionBoard>

/**
 * Follow every record of one mission.
 * @param missionId - the mission.
 * @param signal - Client observation lifetime.
 * @returns the mission's detail after each change of the service's records; `null` once it no longer exists.
 */
@Remote({ mode: 'stream' }) async *watch(missionId: MissionId, signal: AbortSignal): AsyncIterable<MissionDetail | null>

/**
 * Create a mission.
 * @param request - objective, repository, criteria, and constraints.
 * @param signal - cancellation of Git reads.
 * @returns the new mission's id.
 */
@Remote async create(request: CreateMissionRequest, signal: AbortSignal): Promise<MissionId>

/**
 * Change a mission's status.
 * @param request - mission, target status, reason, read revision, and completion exception.
 */
@Remote async transition(request: MissionTransitionRequest): Promise<void>

/**
 * Add a candidate in its own worktree.
 * @param request - label, approach, and executor.
 * @param signal - cancellation of Git commands.
 * @returns the candidate's id.
 */
@Remote async addCandidate(request: CreateCandidateRequest, signal: AbortSignal): Promise<CandidateId>

/**
 * Start a candidate's agent.
 * @param candidateId - the candidate.
 * @param signal - cancellation of the start.
 */
@Remote async start(candidateId: CandidateId, signal: AbortSignal): Promise<void>

/**
 * Send an instruction to a Session candidate.
 * @param candidateId - the candidate.
 * @param text - the instruction.
 * @param signal - cancellation.
 */
@Remote async instruct(candidateId: CandidateId, text: string, signal: AbortSignal): Promise<void>

/**
 * Stop a candidate's agent; its checkout stays.
 * @param candidateId - the candidate.
 */
@Remote async cancel(candidateId: CandidateId): Promise<void>

/**
 * Verify candidates, the baseline first.
 * @param missionId - the mission.
 * @param candidateIds - candidates to verify; every one when `null`.
 * @param signal - cancellation; the run is then recorded as interrupted.
 * @returns how many runs completed.
 */
@Remote async verify(missionId: MissionId, candidateIds: CandidateId[] | null, signal: AbortSignal): Promise<number>

/**
 * Base and candidate text of one changed file.
 * @param candidateId - the candidate.
 * @param path - repository-relative path.
 * @param signal - cancellation.
 * @returns both texts at the recorded revision.
 */
@Remote async fileDiff(candidateId: CandidateId, path: string, signal: AbortSignal): Promise<CandidateFileDiff>

/**
 * Draft a review comment on lines of a candidate file.
 * @param request - candidate, path, range, and comment.
 * @param signal - cancellation.
 * @returns the draft's id.
 */
@Remote async annotate(request: AnnotateRequest, signal: AbortSignal): Promise<AnnotationId>

/**
 * Delete a draft comment or mark a comment resolved.
 * @param annotationId - the comment.
 * @param change - `deleted` or `resolved`.
 */
@Remote async settleAnnotation(annotationId: AnnotationId, change: 'deleted' | 'resolved'): Promise<void>

/**
 * Send a candidate's draft comments to its agent as one revision request.
 * @param candidateId - the candidate.
 * @param signal - cancellation of delivery.
 */
@Remote async submitReview(candidateId: CandidateId, signal: AbortSignal): Promise<void>

/**
 * Select the candidate the mission delivers.
 * @param missionId - the mission.
 * @param candidateId - the candidate.
 * @param exception - written reason to select a candidate that is not eligible, or `null`.
 */
@Remote async select(missionId: MissionId, candidateId: CandidateId, exception: string | null): Promise<void>

/**
 * Reject a candidate.
 * @param candidateId - the candidate.
 * @param reason - why.
 */
@Remote async reject(candidateId: CandidateId, reason: string): Promise<void>

/**
 * Answer or dismiss an Inbox item.
 * @param attentionId - the item.
 * @param optionId - the chosen option, or `null` to dismiss.
 */
@Remote async answer(attentionId: AttentionId, optionId: string | null): Promise<void>

/**
 * Remove a candidate's checkout and keep its branch.
 * @param candidateId - the candidate.
 * @param preserveUnrecorded - commit changes the mission did not record instead of refusing.
 * @param signal - cancellation.
 */
@Remote async cleanup(candidateId: CandidateId, preserveUnrecorded: boolean, signal: AbortSignal): Promise<void>

/**
 * Commit the selected candidate to its branch for a person to merge. Nothing is merged or pushed.
 * @param missionId - the mission.
 * @param signal - cancellation.
 * @returns the branch, its commit, and the merge command.
 */
@Remote async prepareIntegration(missionId: MissionId, signal: AbortSignal): Promise<IntegrationPlan>
```

Source: [`packages/experimental/client-ui-mission/src/index.ts`](../../packages/experimental/client-ui-mission/src/index.ts)

<a id="ctxmissions--missionservice"></a>

### `ctx.missions` — `MissionService`

Mission service: durable records, candidate worktrees, independent verification, review routing, and the attention Inbox.

```ts cordis-catalog
/**
 * The mission list and every open attention item, newest first.
 * @returns the board.
 */
board(): MissionBoard

/**
 * Every record of one mission with its comparison.
 * @param missionId - the mission.
 * @returns the detail.
 * @throws {MissionError} `MISSION_NOT_FOUND`.
 */
detail(missionId: MissionId): MissionDetail

/**
 * Stream the board: the current board first, then a board after each change.
 * Intermediate boards may be skipped when the reader is slower than changes.
 * @param signal - ends the stream.
 * @returns boards in publication order.
 */
async *follow(signal: AbortSignal): AsyncIterable<MissionBoard>

/**
 * Create a mission. The base revision resolves to a commit now, so every
 * candidate starts from the same code even when the branch moves later.
 * @param request - objective, repository, criteria, and constraints.
 * @param actor - creator.
 * @param signal - cancellation of Git reads.
 * @returns the stored mission, `ready` when it has acceptance criteria, otherwise `draft`.
 * @throws {MissionError} `MISSION_INVALID_ARGUMENT` or `MISSION_COMMAND_FAILED`.
 */
async create(request: CreateMissionRequest, actor: MissionActor, signal: AbortSignal): Promise<EngineeringMission>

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
async transition( missionId: MissionId, to: MissionStatus, reason: string, actor: MissionActor, options: { readonly expectedRevision?: number; readonly exception?: string } = {}, ): Promise<EngineeringMission>

/**
 * Create a candidate in a new worktree on a new branch at the mission base.
 * @param request - label, approach, and executor.
 * @param actor - creator.
 * @param signal - cancellation of Git commands.
 * @returns the candidate, `ready` once its checkout exists.
 * @throws {MissionError} `MISSION_BUDGET_EXCEEDED`, `MISSION_TRANSITION_REFUSED` for a closed mission,
 *   `MISSION_CONFLICT` when the branch or path exists, or a Git failure.
 */
async createCandidate(request: CreateCandidateRequest, actor: MissionActor, signal: AbortSignal): Promise<SolutionCandidate>

/**
 * Start a candidate's agent: a Wish Session in the checkout receives the
 * mission prompt, or the candidate's script runs.
 * @param candidateId - the candidate.
 * @param actor - who starts it.
 * @param signal - cancellation of the start itself.
 * @returns the running candidate.
 * @throws {MissionError} `MISSION_BUDGET_EXCEEDED`, `MISSION_TRANSITION_REFUSED`, or `MISSION_UNAVAILABLE`.
 */
async start(candidateId: CandidateId, actor: MissionActor, signal: AbortSignal): Promise<SolutionCandidate>

/**
 * Send a free-form instruction to a candidate's Session.
 * @param candidateId - the candidate.
 * @param text - the instruction.
 * @param signal - cancellation.
 * @throws {MissionError} `MISSION_INVALID_ARGUMENT` for a candidate without a Session.
 */
async instruct(candidateId: CandidateId, text: string, signal: AbortSignal): Promise<void>

/**
 * Stop a candidate's agent. A Session candidate's current turn is cancelled;
 * a script stops before its next step. Its checkout is kept.
 * @param candidateId - the candidate.
 * @returns the cancelled candidate.
 */
async cancel(candidateId: CandidateId): Promise<SolutionCandidate>

/**
 * Record the candidate checkout's current state and its changed files.
 * @param candidateId - the candidate.
 * @param signal - cancellation.
 * @returns the candidate with its new revision.
 */
async refresh(candidateId: CandidateId, signal: AbortSignal): Promise<SolutionCandidate>

/**
 * Base and candidate text of one file for review.
 * @param candidateId - the candidate.
 * @param path - repository-relative path.
 * @param signal - cancellation.
 * @returns both texts at the candidate's recorded revision.
 */
async fileDiff(candidateId: CandidateId, path: string, signal: AbortSignal): Promise<CandidateFileDiff>

/**
 * Run every check criterion in each named candidate's checkout, baseline
 * first, one candidate at a time so measurements do not compete.
 * @param missionId - the mission.
 * @param candidateIds - candidates to verify; every verifiable candidate when `null`.
 * @param actor - who asked.
 * @param signal - cancellation; an aborted run is recorded as interrupted.
 * @returns the completed runs.
 */
async verify( missionId: MissionId, candidateIds: readonly CandidateId[] | null, actor: MissionActor, signal: AbortSignal, ): Promise<VerificationRun[]>

/**
 * Draft a review annotation on the candidate's recorded revision.
 * @param request - candidate, path, range, and comment.
 * @param actor - reviewer.
 * @param signal - cancellation of the file read.
 * @returns the draft annotation.
 * @throws {MissionError} `MISSION_INVALID_ARGUMENT` for a range outside the file.
 */
async annotate(request: AnnotateRequest, actor: MissionActor, signal: AbortSignal): Promise<ReviewAnnotation>

/**
 * Edit a draft's comment, resolve an annotation, or delete a draft.
 * @param annotationId - the annotation.
 * @param change - new comment text, `resolved`, or `deleted`.
 * @param actor - reviewer.
 * @returns the annotation after the change, or `null` once deleted.
 */
async updateAnnotation( annotationId: AnnotationId, change: { readonly body?: string; readonly status?: 'resolved' | 'deleted' }, actor: MissionActor, ): Promise<ReviewAnnotation | null>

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
async submitReview(candidateId: CandidateId, actor: MissionActor, signal: AbortSignal): Promise<ReviewBatch>

/**
 * Select the candidate the mission delivers. Only a human may select, and
 * only an eligible candidate unless a written exception is given.
 * @param missionId - the mission.
 * @param candidateId - the candidate.
 * @param actor - who selects.
 * @param exception - written reason to select a candidate that is not eligible.
 * @returns the updated mission.
 */
async select(missionId: MissionId, candidateId: CandidateId, actor: MissionActor, exception: string | null): Promise<EngineeringMission>

/**
 * Reject a candidate: its agent stops and it leaves the comparison's selection.
 * @param candidateId - the candidate.
 * @param reason - why.
 * @param actor - who.
 * @returns the rejected candidate.
 */
async reject(candidateId: CandidateId, reason: string, actor: MissionActor): Promise<SolutionCandidate>

/**
 * Answer or dismiss an attention item. Items that route to a Session
 * approval or question are decided there; here they can only be opened.
 * @param attentionId - the item.
 * @param answer - chosen option and optional text.
 * @param actor - who answers.
 * @returns the resolved item.
 * @throws {MissionError} `MISSION_TRANSITION_REFUSED` for an item another surface must decide.
 */
async answer( attentionId: AttentionId, answer: { readonly optionId: string | null; readonly text?: string }, actor: MissionActor, ): Promise<AttentionItem>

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
async cleanup( candidateId: CandidateId, options: { readonly preserveUnrecorded: boolean }, actor: MissionActor, signal: AbortSignal, ): Promise<SolutionCandidate>

/**
 * Commit the selected candidate's recorded changes to its branch so a
 * person can merge it. Nothing is merged, pushed, or published.
 * @param missionId - the mission.
 * @param signal - cancellation.
 * @returns the branch, its commit, and the command a person runs to integrate it.
 */
async prepareIntegration(missionId: MissionId, signal: AbortSignal): Promise<{ branch: string; commit: string; command: string }>
```

Source: [`packages/experimental/mission/src/index.ts`](../../packages/experimental/mission/src/index.ts)

<a id="ctxuaippanel--uaippanelcontroller"></a>

### `ctx.uaipPanel` — `UaipPanelController`

Remote face of the platform for the Agents page.

```ts cordis-catalog
/**
 * Follow every workspace and its missions.
 * @param signal - Client observation lifetime.
 * @returns the current board, then a board whenever it changes.
 */
@Remote({ mode: 'stream' }) async *follow(signal: AbortSignal): AsyncIterable<Board>

/**
 * Follow one mission, whichever surface started it. A dropped connection is
 * reopened after the last event seen, so nothing is missed or repeated.
 * @param ecosystem - the workspace it belongs to.
 * @param missionId - the mission.
 * @param signal - Client observation lifetime.
 * @returns the mission after each change; `offline` marks a last known state.
 */
@Remote({ mode: 'stream' }) async *watch(ecosystem: string, missionId: string, signal: AbortSignal): AsyncIterable<MissionView>

/**
 * Ask an industry agent for a mission.
 * @param request - the workspace and the person's own words.
 * @param signal - cancellation of the request, not of the mission.
 * @returns the mission's id.
 */
@Remote async start(request: StartRequest, signal: AbortSignal): Promise<string>

/**
 * Record a person's decision about the exact scope the page showed.
 * @param request - the mission, the scope digest, and the decision.
 * @param signal - cancellation of the request.
 */
@Remote async decide(request: DecideRequest, signal: AbortSignal): Promise<void>

/**
 * Stop a mission.
 * @param request - the mission and its scope digest.
 * @param signal - cancellation of the request.
 */
@Remote async cancel(request: CancelRequest, signal: AbortSignal): Promise<void>
```

Source: [`packages/experimental/client-ui-uaip/src/index.ts`](../../packages/experimental/client-ui-uaip/src/index.ts)
<!-- END GENERATED cordis-surface -->
