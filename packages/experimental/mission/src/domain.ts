/**
 * Pure mission rules: the status transition table, completion and selection
 * authority, metric parsing, candidate eligibility, comparison, review
 * annotation re-anchoring, and the revision instruction text. No I/O.
 * @module @deepseek-ai/dsh-mission/domain
 */

import { createHash } from 'node:crypto'
import type {
  AcceptanceCriterion,
  CandidateComparison,
  CheckStatus,
  ConstraintOperator,
  EligibilityReason,
  Eligibility,
  EngineeringMission,
  LineRange,
  MissionActor,
  MissionComparison,
  MissionConstraint,
  MissionStatus,
  ReviewAnnotation,
  SolutionCandidate,
  VerificationRun,
} from './types.ts'

/**
 * Every allowed status change. A status absent from a list cannot be reached
 * from that state; `archived` is final.
 */
export const MISSION_TRANSITIONS: Readonly<Record<MissionStatus, readonly MissionStatus[]>> = {
  'draft': ['planning', 'ready', 'cancelled'],
  'planning': ['draft', 'ready', 'blocked', 'cancelled'],
  'ready': ['planning', 'running', 'cancelled'],
  'running': ['waiting-for-input', 'waiting-for-approval', 'blocked', 'verifying', 'review-required', 'failed', 'cancelled'],
  'waiting-for-input': ['running', 'waiting-for-approval', 'verifying', 'review-required', 'blocked', 'cancelled'],
  'waiting-for-approval': ['running', 'waiting-for-input', 'verifying', 'review-required', 'blocked', 'cancelled'],
  'blocked': ['planning', 'running', 'failed', 'cancelled'],
  'verifying': ['running', 'waiting-for-input', 'waiting-for-approval', 'review-required', 'blocked', 'failed', 'cancelled'],
  'review-required': ['running', 'waiting-for-input', 'waiting-for-approval', 'verifying', 'completed', 'failed', 'cancelled'],
  'completed': ['archived'],
  'failed': ['planning', 'archived'],
  'cancelled': ['planning', 'archived'],
  'archived': [],
}

/** Statuses the service reconciles from candidate, attention, and verification facts. */
export const ACTIVE_STATUSES: readonly MissionStatus[] = [
  'running', 'waiting-for-input', 'waiting-for-approval', 'verifying', 'review-required',
]

/** Statuses after which no candidate may start or be created. */
export const CLOSED_STATUSES: readonly MissionStatus[] = ['completed', 'failed', 'cancelled', 'archived']

/**
 * Explain why a transition is refused, or `undefined` when it is allowed.
 * @param mission - the mission as stored.
 * @param to - requested status.
 * @param actor - who requests it.
 * @param eligibleSelection - whether the selected candidate is eligible on current evidence.
 * @param exception - a human's written reason to complete without an eligible selection.
 * @returns a refusal message, or `undefined`.
 */
export function transitionRefusal(
  mission: EngineeringMission,
  to: MissionStatus,
  actor: MissionActor,
  eligibleSelection: boolean,
  exception: string | null,
): string | undefined {
  if (!MISSION_TRANSITIONS[mission.status].includes(to)) {
    return `a mission cannot move from ${mission.status} to ${to}`
  }
  if (to === 'completed') {
    if (actor.kind !== 'human') return 'only a human can complete a mission'
    if (mission.selectedCandidateId === null && exception === null) {
      return 'select a candidate, or record a written exception, before completing the mission'
    }
    if (!eligibleSelection && exception === null) {
      return 'the selected candidate does not satisfy the acceptance criteria on current evidence; record a written exception to complete anyway'
    }
  }
  return undefined
}

/**
 * Derive the active status from live facts, in priority order: a running
 * verification, an open approval, an open clarification, a candidate awaiting
 * review, and otherwise running.
 * @param facts - counts read from the mission's records.
 * @returns the active status these facts imply.
 */
export function derivedActiveStatus(facts: {
  readonly verifying: boolean
  readonly openApprovals: number
  readonly openClarifications: number
  readonly runningAgents: number
  readonly reviewable: number
}): MissionStatus {
  if (facts.verifying) return 'verifying'
  if (facts.openApprovals > 0) return 'waiting-for-approval'
  if (facts.openClarifications > 0) return 'waiting-for-input'
  if (facts.runningAgents === 0 && facts.reviewable > 0) return 'review-required'
  return 'running'
}

/** Prefix of a metric line in check output. */
export const METRIC_LINE_PREFIX = 'WISH_METRIC '

/**
 * Read `WISH_METRIC <name>=<number>` lines. A later line for the same name
 * replaces an earlier one; malformed lines and non-finite numbers are ignored.
 * @param output - collected check output.
 * @returns metric values by name.
 */
export function parseMetrics(output: string): Record<string, number> {
  const metrics: Record<string, number> = {}
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed.startsWith(METRIC_LINE_PREFIX)) continue
    const match = /^([a-z][a-z0-9_.-]*)=(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)$/i.exec(trimmed.slice(METRIC_LINE_PREFIX.length).trim())
    if (match === null) continue
    const value = Number(match[2])
    if (Number.isFinite(value)) metrics[match[1] as string] = value
  }
  return metrics
}

/**
 * Compare two numbers with a constraint operator.
 * @param actual - measured value.
 * @param op - operator.
 * @param bound - bound value.
 * @returns whether the bound holds.
 */
export function satisfies(actual: number, op: ConstraintOperator, bound: number): boolean {
  switch (op) {
    case '<=': return actual <= bound
    case '>=': return actual >= bound
    case '<': return actual < bound
    case '>': return actual > bound
    case '==': return actual === bound
  }
}

/**
 * Latest completed run of one candidate, by start time.
 * @param runs - Runs of any candidate, in any order.
 * @param candidateId - Candidate whose runs count.
 * @returns The run that started last, or undefined when none completed.
 */
export function latestRun(runs: readonly VerificationRun[], candidateId: string): VerificationRun | undefined {
  let latest: VerificationRun | undefined
  for (const run of runs) {
    if (run.candidateId !== candidateId || run.status !== 'completed') continue
    if (latest === undefined || run.startedAt > latest.startedAt) latest = run
  }
  return latest
}

function metricsOf(run: VerificationRun | undefined): Record<string, number> {
  const metrics: Record<string, number> = {}
  for (const result of run?.results ?? []) Object.assign(metrics, result.metrics)
  return metrics
}

function criterionReason(criterion: AcceptanceCriterion, status: CheckStatus | undefined): EligibilityReason | undefined {
  if (criterion.kind === 'manual') {
    return criterion.required
      ? { code: 'manual-unattested', criterionId: criterion.id, message: `${criterion.title} needs a human attestation` }
      : undefined
  }
  if (!criterion.required || status === 'passed') return undefined
  if (status === 'failed') {
    return { code: 'required-failed', criterionId: criterion.id, message: `${criterion.title} failed` }
  }
  return {
    code: 'required-inconclusive',
    criterionId: criterion.id,
    message: `${criterion.title} is ${status ?? 'not-run'}`,
  }
}

/**
 * Decide whether a candidate may be selected. Hard constraints and required
 * checks decide; soft constraints only add reasons. No weighted score exists.
 * @param mission - criteria and constraints.
 * @param candidate - the candidate, with its current revision.
 * @param run - its latest completed run, if any.
 * @param baselineRun - the baseline's latest completed run, for relative constraints.
 * @returns the verdict and every reason behind it.
 */
export function evaluateEligibility(
  mission: EngineeringMission,
  candidate: SolutionCandidate,
  run: VerificationRun | undefined,
  baselineRun: VerificationRun | undefined,
): { eligibility: Eligibility; reasons: EligibilityReason[] } {
  if (run === undefined) {
    return { eligibility: 'incomplete', reasons: [{ code: 'no-evidence', message: 'no verification has run for this candidate' }] }
  }
  if (candidate.revision === null || run.revision !== candidate.revision) {
    return {
      eligibility: 'incomplete',
      reasons: [{ code: 'stale-evidence', message: 'the candidate changed after its last verification' }],
    }
  }
  const reasons: EligibilityReason[] = []
  const statuses = new Map(run.results.map(result => [result.criterionId, result.status]))
  for (const criterion of mission.acceptanceCriteria) {
    const reason = criterionReason(criterion, statuses.get(criterion.id))
    if (reason !== undefined) reasons.push(reason)
  }
  const metrics = metricsOf(run)
  const baseline = metricsOf(baselineRun)
  for (const constraint of mission.constraints) {
    // The baseline is the reference of a relative constraint, not subject to it.
    if (candidate.baseline && constraint.relativeToBaseline) continue
    const reason = constraintReason(constraint, metrics, baseline, baselineRun !== undefined)
    if (reason !== undefined) reasons.push(reason)
  }
  const codes = new Set(reasons.map(reason => reason.code))
  let eligibility: Eligibility = 'eligible'
  if (codes.has('required-failed') || codes.has('hard-constraint-violated')) eligibility = 'ineligible'
  else if (codes.has('required-inconclusive') || codes.has('metric-missing') || codes.has('baseline-missing')) eligibility = 'inconclusive'
  else if (codes.has('manual-unattested')) eligibility = 'incomplete'
  if (eligibility === 'eligible') reasons.push({ code: 'satisfied', message: 'every required check passed and every hard constraint holds' })
  return { eligibility, reasons }
}

function constraintReason(
  constraint: MissionConstraint,
  metrics: Record<string, number>,
  baseline: Record<string, number>,
  hasBaseline: boolean,
): EligibilityReason | undefined {
  const actual = metrics[constraint.metric]
  if (actual === undefined) {
    return constraint.hard
      ? { code: 'metric-missing', constraintId: constraint.id, message: `${constraint.title}: metric ${constraint.metric} was not reported` }
      : undefined
  }
  let bound = constraint.value
  if (constraint.relativeToBaseline) {
    const reference = baseline[constraint.metric]
    if (!hasBaseline || reference === undefined) {
      return constraint.hard
        ? { code: 'baseline-missing', constraintId: constraint.id, message: `${constraint.title}: no baseline measurement of ${constraint.metric}` }
        : undefined
    }
    bound = reference * constraint.value
  }
  if (satisfies(actual, constraint.op, bound)) return undefined
  return {
    code: constraint.hard ? 'hard-constraint-violated' : 'soft-constraint-violated',
    constraintId: constraint.id,
    message: `${constraint.title}: ${constraint.metric} = ${formatNumber(actual)}, required ${constraint.op} ${formatNumber(bound)}`,
  }
}

/**
 * Render a number with at most four significant decimals.
 * @param value - number to render.
 * @returns compact text.
 */
export function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(6)))
}

/**
 * Build the comparison of every candidate of a mission.
 * @param mission - the mission.
 * @param candidates - its candidates, baseline included.
 * @param runs - its verification runs.
 * @param annotations - its review annotations.
 * @param now - generation time.
 * @returns the comparison, baseline separated from solution candidates.
 */
export function compareCandidates(
  mission: EngineeringMission,
  candidates: readonly SolutionCandidate[],
  runs: readonly VerificationRun[],
  annotations: readonly ReviewAnnotation[],
  now: string,
): MissionComparison {
  const baseline = candidates.find(candidate => candidate.baseline)
  const baselineRun = baseline === undefined ? undefined : latestRun(runs, baseline.id)
  const row = (candidate: SolutionCandidate): CandidateComparison => {
    const run = latestRun(runs, candidate.id)
    const verdict = evaluateEligibility(mission, candidate, run, candidate.baseline ? undefined : baselineRun)
    const checks: Record<string, CheckStatus> = {}
    for (const result of run?.results ?? []) checks[result.criterionId] = result.status
    return {
      candidateId: candidate.id,
      label: candidate.label,
      executor: candidate.executor,
      eligibility: verdict.eligibility,
      reasons: verdict.reasons,
      runId: run?.id ?? null,
      checks,
      metrics: metricsOf(run),
      changedFiles: candidate.changedFiles.length,
      additions: candidate.changedFiles.reduce((sum, file) => sum + file.additions, 0),
      deletions: candidate.changedFiles.reduce((sum, file) => sum + file.deletions, 0),
      openAnnotations: annotations.filter(annotation => annotation.candidateId === candidate.id
        && (annotation.status === 'draft' || annotation.status === 'submitted' || annotation.status === 'outdated')).length,
    }
  }
  return {
    missionId: mission.id,
    baseline: baseline === undefined ? null : row(baseline),
    candidates: candidates.filter(candidate => !candidate.baseline && candidate.status !== 'cleaned').map(row),
    generatedAt: now,
  }
}

/**
 * SHA-256 hex digest of a text.
 * @param text - text to digest.
 * @returns lowercase hex digest.
 */
export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

/**
 * Lines of a range as stored in an annotation excerpt.
 * @param text - full file text.
 * @param range - 1-based inclusive range.
 * @returns the excerpt, or `undefined` when the range lies outside the text.
 */
export function excerptOf(text: string, range: LineRange): string | undefined {
  const lines = text.split('\n')
  if (range.start < 1 || range.end < range.start || range.end > lines.length) return undefined
  return lines.slice(range.start - 1, range.end).join('\n')
}

/** Result of re-anchoring one annotation against a new revision of its file. */
export type ReanchorResult =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'moved'; readonly range: LineRange }
  | { readonly kind: 'outdated'; readonly reason: string }

/**
 * Find an annotation's excerpt in a new file text. The annotation moves only
 * when its exact lines occur exactly once; a missing, deleted, or repeated
 * excerpt makes it outdated, so an old instruction never attaches to other code.
 * @param annotation - the annotation as anchored.
 * @param text - the file text at the new revision, or `null` when the file no longer exists.
 * @returns the re-anchoring outcome.
 */
export function reanchor(annotation: ReviewAnnotation, text: string | null): ReanchorResult {
  if (text === null) return { kind: 'outdated', reason: 'the file no longer exists' }
  if (annotation.range === null) return { kind: 'unchanged' }
  const current = excerptOf(text, annotation.range)
  if (current === annotation.excerpt) return { kind: 'unchanged' }
  const lines = text.split('\n')
  const height = annotation.range.end - annotation.range.start + 1
  const matches: number[] = []
  for (let start = 1; start + height - 1 <= lines.length; start++) {
    if (lines.slice(start - 1, start - 1 + height).join('\n') === annotation.excerpt) matches.push(start)
  }
  if (matches.length === 1) {
    const start = matches[0] as number
    return { kind: 'moved', range: { start, end: start + height - 1 } }
  }
  return {
    kind: 'outdated',
    reason: matches.length === 0 ? 'the annotated lines changed' : 'the annotated lines now occur more than once',
  }
}

/**
 * The revision request a review batch delivers: the mission objective, then
 * each annotation with its location, the exact lines, and the comment.
 * @param mission - the mission.
 * @param candidate - the candidate addressed.
 * @param annotations - the annotations in the batch.
 * @returns plain text instruction for the candidate's agent.
 */
export function revisionInstruction(
  mission: EngineeringMission,
  candidate: SolutionCandidate,
  annotations: readonly ReviewAnnotation[],
): string {
  const lines = [
    `Review of candidate "${candidate.label}" for the mission "${mission.title}".`,
    `Mission objective: ${mission.objective}`,
    '',
    `Address each of the ${annotations.length} review comments below in this checkout, keep the public API unless a comment says otherwise, and keep every acceptance check passing.`,
  ]
  annotations.forEach((annotation, index) => {
    let where = annotation.path
    if (annotation.range !== null) {
      where += `:${annotation.range.start}`
      if (annotation.range.end !== annotation.range.start) where += `-${annotation.range.end}`
    }
    lines.push('', `${index + 1}. ${where}`)
    if (annotation.range !== null) {
      lines.push('```', annotation.excerpt, '```')
    }
    lines.push(annotation.body)
  })
  return lines.join('\n')
}

/**
 * The first prompt a session candidate receives.
 * @param mission - the mission.
 * @param candidate - the candidate.
 * @returns plain text task for the candidate's agent.
 */
export function candidatePrompt(mission: EngineeringMission, candidate: SolutionCandidate): string {
  const lines = [
    `You are working on one solution candidate ("${candidate.label}") of the engineering mission "${mission.title}".`,
    `Objective: ${mission.objective}`,
    `Approach to explore: ${candidate.approach}`,
    `Work only inside this checkout (${candidate.worktreePath}); it is an isolated Git worktree on branch ${candidate.branch}. Do not commit, push, or merge.`,
  ]
  if (mission.acceptanceCriteria.length > 0) {
    lines.push('', 'The Host verifies your work independently with these acceptance criteria:')
    for (const criterion of mission.acceptanceCriteria) {
      const command = criterion.check === undefined ? '' : ` (\`${criterion.check.argv.join(' ')}\`)`
      lines.push(`- ${criterion.required ? 'required' : 'optional'}: ${criterion.title}${command}`)
    }
  }
  if (mission.constraints.length > 0) {
    lines.push('', 'Constraints:')
    for (const constraint of mission.constraints) {
      const bound = constraint.relativeToBaseline ? `${constraint.value}× baseline` : formatNumber(constraint.value)
      lines.push(`- ${constraint.hard ? 'hard' : 'soft'}: ${constraint.title} (${constraint.metric} ${constraint.op} ${bound})`)
    }
  }
  lines.push('', 'When you finish, summarize what you changed and why. Ask the user if a requirement is ambiguous.')
  return lines.join('\n')
}
