/**
 * Wire and storage vocabulary of the Wish mission domain: durable engineering
 * missions, their solution candidates, independent verification evidence,
 * review annotations, and the attention items that ask a human to decide.
 *
 * Every type here is JSON-compatible so the same shape is stored, streamed to
 * the Client, and compared in tests. This module contains only types.
 * @module @deepseek-ai/dsh-mission/types
 */

import type { Branded } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Stable mission identity, `mis_` followed by a UUID. */
export type MissionId = Branded<'mission-id'>
/** Stable candidate identity, `cand_` followed by a UUID. */
export type CandidateId = Branded<'mission-candidate-id'>
/** Stable verification run identity, `run_` followed by a UUID. */
export type VerificationRunId = Branded<'mission-run-id'>
/** Stable review annotation identity, `ann_` followed by a UUID. */
export type AnnotationId = Branded<'mission-annotation-id'>
/** Stable attention item identity, `att_` followed by a UUID. */
export type AttentionId = Branded<'mission-attention-id'>
/** Stable review batch identity, `rev_` followed by a UUID. */
export type ReviewBatchId = Branded<'mission-review-batch-id'>

/**
 * Who caused a change. Only a `human` may select a candidate, complete a
 * mission, or record an exception: a model or a scripted agent never approves
 * its own outcome.
 */
export interface MissionActor {
  readonly kind: 'human' | 'agent' | 'system'
  /** Display identity: `owner` for the Host owner, a candidate id for an agent, a subsystem name for `system`. */
  readonly id: string
}

/**
 * Lifecycle of a mission. Manual states change only through an explicit
 * transition; the active states (`running`, `waiting-for-input`,
 * `waiting-for-approval`, `verifying`, `review-required`) are also reconciled
 * by the service from candidate, attention, and verification facts.
 */
export type MissionStatus =
  | 'draft'
  | 'planning'
  | 'ready'
  | 'running'
  | 'waiting-for-input'
  | 'waiting-for-approval'
  | 'blocked'
  | 'verifying'
  | 'review-required'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'archived'

/** One recorded status change with its cause. */
export interface MissionTransition {
  readonly from: MissionStatus | null
  readonly to: MissionStatus
  readonly at: string
  readonly actor: MissionActor
  readonly reason: string
  /** Mission revision this transition produced. */
  readonly revision: number
}

/** A metric bound evaluated against verification evidence. */
export type ConstraintOperator = '<=' | '>=' | '<' | '>' | '=='

/** Line pattern `WISH_METRIC <name>=<number>` read from a check's output. */
export interface MetricSpec {
  /** Metric name, `[a-z][a-z0-9_.-]*`. */
  readonly name: string
  /** Display unit, such as `ops/s` or `ms`. */
  readonly unit?: string
  /** Whether a larger value is better; used only for presentation and relative constraints. */
  readonly higherIsBetter?: boolean
}

/**
 * One check that the Host runs itself in each candidate's checkout. The argv
 * is never shell-interpreted; the human who writes the mission authorizes it.
 */
export interface VerificationCheck {
  readonly argv: readonly string[]
  /** Deadline for one execution. */
  readonly timeoutMs: number
  /** Metrics the check reports through `WISH_METRIC` lines. */
  readonly metrics: readonly MetricSpec[]
}

/** One acceptance criterion: an executable check or a statement a human attests. */
export interface AcceptanceCriterion {
  readonly id: string
  readonly title: string
  /** A required criterion must pass for a candidate to be eligible. */
  readonly required: boolean
  readonly kind: 'check' | 'manual'
  /** Present exactly when `kind` is `check`. */
  readonly check?: VerificationCheck
}

/**
 * A bound on one metric. A hard constraint makes a violating candidate
 * ineligible whatever else it achieves; a soft constraint is reported only.
 * With `relativeToBaseline`, `value` is a ratio of the baseline measurement
 * (`1.3` with `>=` means at least 30% above the baseline).
 */
export interface MissionConstraint {
  readonly id: string
  readonly title: string
  readonly metric: string
  readonly op: ConstraintOperator
  readonly value: number
  readonly hard: boolean
  readonly relativeToBaseline: boolean
}

/** A piece of knowledge a human attached to the mission, cited with its source revision. */
export interface KnowledgeReference {
  readonly id: string
  readonly title: string
  /** File path inside a mission repository, or an absolute URI. */
  readonly uri: string
  /** Revision the reference was read at; `null` when unknown. */
  readonly revision: string | null
}

/** Requirements on evidence before a candidate may be selected. */
export interface VerificationPolicy {
  /** Evidence must be produced by the Host, never reported by the candidate's agent. */
  readonly independent: true
  /** Evidence must describe the candidate's current revision. */
  readonly requireCurrentRevision: true
}

/** Limits on what the mission may consume. */
export interface MissionBudget {
  /** Most candidates the mission may create, baseline excluded. */
  readonly maxCandidates: number
  /** Most candidates whose agents may run at the same time. */
  readonly maxConcurrentAgents: number
}

/** The durable engineering mission. */
export interface EngineeringMission {
  readonly id: MissionId
  readonly schemaVersion: 1
  readonly title: string
  readonly objective: string
  /** Absolute top-level directory of the repository the mission changes. */
  readonly repositoryRoot: string
  /** Revision every candidate starts from, resolved to a commit at creation. */
  readonly baseCommit: string
  /** The ref the human named for the base, kept for display. */
  readonly baseRef: string
  readonly acceptanceCriteria: readonly AcceptanceCriterion[]
  readonly constraints: readonly MissionConstraint[]
  readonly knowledgeReferences: readonly KnowledgeReference[]
  readonly verificationPolicy: VerificationPolicy
  readonly budget: MissionBudget
  readonly status: MissionStatus
  readonly selectedCandidateId: CandidateId | null
  /** Human exception that completed the mission without an eligible candidate, if any. */
  readonly completionException: string | null
  readonly history: readonly MissionTransition[]
  /** Compare-and-set revision, incremented by every write. */
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly createdBy: MissionActor
}

/**
 * How a candidate's changes are produced. `session` runs an ordinary Wish
 * Session in the candidate checkout with the chosen Agent preset. `scripted`
 * replays a deterministic, data-only script from the repository: it is
 * reproducible pipeline evidence, never model qualification.
 */
export type CandidateExecutor =
  | { readonly kind: 'session'; readonly agentPreset: string | null }
  | { readonly kind: 'scripted'; readonly script: string }
  | { readonly kind: 'baseline' }

/** Lifecycle of one candidate. */
export type CandidateStatus =
  | 'creating'
  | 'ready'
  | 'running'
  | 'waiting'
  | 'idle'
  | 'failed'
  | 'cancelled'
  | 'selected'
  | 'rejected'
  | 'cleaned'

/** One path a candidate changed relative to the mission base. */
export interface ChangedFile {
  readonly path: string
  readonly status: 'added' | 'modified' | 'deleted' | 'renamed'
  readonly additions: number
  readonly deletions: number
}

/** What the candidate's agent did last, read from real Session or script events. */
export interface CandidateActivity {
  readonly lastActivityAt: string | null
  /** Short description of the last meaningful event, such as `tool: bash` or `turn ended`. */
  readonly lastEvent: string | null
  /** Tool the agent is executing now, when a tool call is open. */
  readonly currentTool: string | null
  readonly turns: number
}

/** One solution candidate in its own Git worktree. */
export interface SolutionCandidate {
  readonly id: CandidateId
  readonly missionId: MissionId
  readonly label: string
  /** The approach the human asked this candidate to explore. */
  readonly approach: string
  readonly executor: CandidateExecutor
  /** True for the unmodified baseline checkout. */
  readonly baseline: boolean
  readonly baseCommit: string
  readonly branch: string
  readonly worktreePath: string
  readonly status: CandidateStatus
  /** Session that runs the candidate's agent, once started. */
  readonly sessionId: SessionId | null
  /** Tree id of the checkout at the last snapshot, or `null` before the first snapshot. */
  readonly revision: string | null
  readonly changedFiles: readonly ChangedFile[]
  readonly activity: CandidateActivity
  /** Revision requests sent to this candidate. */
  readonly revisionRequests: number
  readonly error: string | null
  readonly createdAt: string
  readonly updatedAt: string
  readonly createdBy: MissionActor
}

/** Outcome of one check execution. */
export type CheckStatus = 'passed' | 'failed' | 'skipped' | 'blocked' | 'not-run' | 'inconclusive'

/** Evidence of one check execution in one checkout. */
export interface CheckResult {
  readonly criterionId: string
  readonly status: CheckStatus
  readonly exitCode: number | null
  readonly signal: string | null
  readonly durationMs: number
  /** SHA-256 of the complete collected stdout and stderr. */
  readonly outputDigest: string | null
  /** Last bytes of the combined output, for display. */
  readonly outputTail: string
  readonly metrics: Readonly<Record<string, number>>
  /** Why the status is not `passed` or `failed`, when applicable. */
  readonly note: string | null
}

/** The machine and toolchain a run executed on. */
export interface RunEnvironment {
  readonly platform: string
  readonly arch: string
  readonly node: string
  readonly git: string
  /** SHA-256 prefix of the host name, so evidence names a machine without disclosing it. */
  readonly hostDigest: string
}

/** One independent execution of the mission's checks against one candidate revision. */
export interface VerificationRun {
  readonly id: VerificationRunId
  readonly missionId: MissionId
  readonly candidateId: CandidateId
  readonly baseCommit: string
  /** Tree id verified; evidence for any other revision is stale. */
  readonly revision: string
  readonly status: 'running' | 'completed' | 'interrupted'
  readonly startedAt: string
  readonly finishedAt: string | null
  readonly environment: RunEnvironment
  readonly results: readonly CheckResult[]
  readonly requestedBy: MissionActor
}

/** Line range in the candidate revision of a file, 1-based and inclusive. */
export interface LineRange {
  readonly start: number
  readonly end: number
}

/** Status of one review annotation. */
export type AnnotationStatus = 'draft' | 'submitted' | 'resolved' | 'outdated'

/** One reviewer comment bound to exact candidate content. */
export interface ReviewAnnotation {
  readonly id: AnnotationId
  readonly missionId: MissionId
  readonly candidateId: CandidateId
  readonly path: string
  /** `null` for a file-level comment. */
  readonly range: LineRange | null
  /** Candidate tree id the anchor was taken from. */
  readonly revision: string
  /** The annotated lines exactly as they read, used to re-anchor after a revision. */
  readonly excerpt: string
  /** SHA-256 of `excerpt`. */
  readonly fingerprint: string
  readonly body: string
  readonly status: AnnotationStatus
  readonly batchId: ReviewBatchId | null
  readonly author: MissionActor
  readonly createdAt: string
  readonly updatedAt: string
  /** Why the annotation is outdated, when it is. */
  readonly outdatedReason: string | null
}

/** One batched revision request delivered to a candidate's agent. */
export interface ReviewBatch {
  readonly id: ReviewBatchId
  readonly missionId: MissionId
  readonly candidateId: CandidateId
  readonly annotationIds: readonly AnnotationId[]
  /** Candidate revision the reviewer saw. */
  readonly revisionBefore: string
  /** Candidate revision after the agent responded, once observed. */
  readonly revisionAfter: string | null
  /** The exact instruction text delivered. */
  readonly instruction: string
  readonly deliveredTo: 'session' | 'script'
  readonly sentAt: string
  readonly author: MissionActor
}

/** Kinds of decisions the Inbox surfaces. */
export type AttentionKind =
  | 'approval-requested'
  | 'clarification-required'
  | 'budget-exceeded'
  | 'verification-failed'
  | 'conflict-detected'
  | 'candidate-ready'
  | 'review-requested'
  | 'environment-unavailable'
  | 'mission-blocked'

/** One action a human may take on an attention item. */
export interface AttentionOption {
  readonly id: string
  readonly label: string
  /** What changes if the human chooses this option. */
  readonly effect: string
  /** Whether the effect can be undone afterwards. */
  readonly reversible: boolean
  /** `route` opens the place that owns the decision; `answer` resolves the item here. */
  readonly mode: 'route' | 'answer'
}

/** One decision the Inbox asks a human to make. */
export interface AttentionItem {
  readonly id: AttentionId
  /** Deduplication key: one open item per key. */
  readonly key: string
  readonly kind: AttentionKind
  readonly missionId: MissionId
  readonly candidateId: CandidateId | null
  readonly sessionId: SessionId | null
  readonly priority: 'high' | 'normal' | 'low'
  readonly status: 'open' | 'resolved' | 'dismissed'
  /** What happened. */
  readonly title: string
  readonly detail: string
  /** Why this requires a human. */
  readonly why: string
  readonly options: readonly AttentionOption[]
  /** How many times the source repeated the same condition. */
  readonly occurrences: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly resolution: AttentionResolution | null
}

/** How an attention item was closed. */
export interface AttentionResolution {
  readonly at: string
  readonly by: MissionActor
  readonly optionId: string | null
  /** Free text answer or the condition that closed the item. */
  readonly evidence: string
}

/** Eligibility of a candidate for selection. */
export type Eligibility = 'eligible' | 'ineligible' | 'incomplete' | 'inconclusive'

/** One reason behind an eligibility verdict. */
export interface EligibilityReason {
  readonly code:
    | 'no-evidence'
    | 'stale-evidence'
    | 'required-failed'
    | 'required-inconclusive'
    | 'manual-unattested'
    | 'hard-constraint-violated'
    | 'soft-constraint-violated'
    | 'metric-missing'
    | 'baseline-missing'
    | 'satisfied'
  readonly message: string
  readonly criterionId?: string
  readonly constraintId?: string
}

/** Comparison of one candidate against the mission's criteria and constraints. */
export interface CandidateComparison {
  readonly candidateId: CandidateId
  readonly label: string
  readonly executor: CandidateExecutor
  readonly eligibility: Eligibility
  readonly reasons: readonly EligibilityReason[]
  readonly runId: VerificationRunId | null
  readonly checks: Readonly<Record<string, CheckStatus>>
  readonly metrics: Readonly<Record<string, number>>
  readonly changedFiles: number
  readonly additions: number
  readonly deletions: number
  readonly openAnnotations: number
}

/** The side-by-side comparison of every candidate of a mission. */
export interface MissionComparison {
  readonly missionId: MissionId
  readonly baseline: CandidateComparison | null
  readonly candidates: readonly CandidateComparison[]
  readonly generatedAt: string
}

/** Every record of one mission, as the Client reads it. */
export interface MissionDetail {
  readonly mission: EngineeringMission
  readonly candidates: readonly SolutionCandidate[]
  readonly runs: readonly VerificationRun[]
  readonly annotations: readonly ReviewAnnotation[]
  readonly batches: readonly ReviewBatch[]
  readonly attention: readonly AttentionItem[]
  readonly comparison: MissionComparison
}

/** One row of the mission list. */
export interface MissionSummary {
  readonly id: MissionId
  readonly title: string
  readonly status: MissionStatus
  readonly repositoryRoot: string
  readonly candidates: number
  readonly runningAgents: number
  readonly openAttention: number
  readonly updatedAt: string
}

/** Everything the board shows: the list and the open Inbox across missions. */
export interface MissionBoard {
  readonly missions: readonly MissionSummary[]
  readonly inbox: readonly AttentionItem[]
  /** Monotonic change counter; a follower re-reads a mission whose detail it shows when this moves. */
  readonly version: number
}

/** Input of a check criterion when creating a mission. */
export interface AcceptanceCriterionInput {
  readonly title: string
  readonly required?: boolean
  readonly kind?: 'check' | 'manual'
  readonly argv?: readonly string[]
  readonly timeoutMs?: number
  readonly metrics?: readonly MetricSpec[]
}

/** Input of a constraint when creating a mission. */
export interface MissionConstraintInput {
  readonly title: string
  readonly metric: string
  readonly op: ConstraintOperator
  readonly value: number
  readonly hard?: boolean
  readonly relativeToBaseline?: boolean
}

/** Request to create a mission. */
export interface CreateMissionRequest {
  readonly title: string
  readonly objective: string
  /** Any directory inside the repository; resolved to its top level. */
  readonly repository: string
  /** Base revision; `HEAD` when omitted. */
  readonly baseRef?: string
  readonly acceptanceCriteria?: readonly AcceptanceCriterionInput[]
  readonly constraints?: readonly MissionConstraintInput[]
  readonly knowledgeReferences?: readonly { readonly title: string; readonly uri: string }[]
  readonly budget?: Partial<MissionBudget>
}

/** Request to create a candidate. */
export interface CreateCandidateRequest {
  readonly missionId: MissionId
  readonly label: string
  readonly approach: string
  readonly executor: CandidateExecutor
}

/** Request to annotate candidate content. */
export interface AnnotateRequest {
  readonly candidateId: CandidateId
  readonly path: string
  readonly range: LineRange | null
  readonly body: string
}

/** Base and candidate text of one changed file. */
export interface CandidateFileDiff {
  readonly path: string
  readonly baseText: string | null
  readonly candidateText: string | null
  /** Candidate revision the text was read from. */
  readonly revision: string
  readonly truncated: boolean
}

/** Data-only deterministic agent script, read from `.wish/agents/<name>.json` in the repository. */
export interface ScriptedAgent {
  readonly schema: 'wish.scripted-agent/v1'
  readonly description: string
  readonly steps: readonly ScriptStep[]
  /** Steps run when a review batch arrives, once per batch, in order. */
  readonly revisions?: readonly (readonly ScriptStep[])[]
}

/** One step of a scripted agent. */
export type ScriptStep =
  | { readonly kind: 'say'; readonly text: string }
  | { readonly kind: 'ask'; readonly question: string; readonly options: readonly string[] }
  | { readonly kind: 'edit'; readonly path: string; readonly find: string; readonly replace: string }
  | { readonly kind: 'write'; readonly path: string; readonly content: string }
