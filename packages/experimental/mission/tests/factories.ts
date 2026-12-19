/** Record builders shared by the mission specs. */
import { brandString } from '@deepseek-ai/dsh-brand'
import type {
  AcceptanceCriterion, CandidateId, CheckResult, EngineeringMission, MissionConstraint, MissionId,
  ReviewAnnotation, AnnotationId, SolutionCandidate, VerificationRun, VerificationRunId,
} from '../src/types.ts'
import { sha256 } from '../src/domain.ts'

export const STAMP = '2026-12-19T00:00:00.000Z'
export const MISSION_ID = brandString<MissionId>('mis_test')
const HUMAN = { kind: 'human', id: 'owner' } as const

/**
 * A mission with the given criteria and constraints.
 * @param fields - fields to replace.
 * @returns the mission.
 */
export function mission(fields: Partial<EngineeringMission> = {}): EngineeringMission {
  return {
    id: MISSION_ID,
    schemaVersion: 1,
    title: 'Faster primes',
    objective: 'Count primes faster without changing the API.',
    repositoryRoot: '/repo',
    baseCommit: 'base',
    baseRef: 'HEAD',
    acceptanceCriteria: [check('c1', 'Tests pass')],
    constraints: [],
    knowledgeReferences: [],
    verificationPolicy: { independent: true, requireCurrentRevision: true },
    budget: { maxCandidates: 4, maxConcurrentAgents: 2 },
    status: 'running',
    selectedCandidateId: null,
    completionException: null,
    history: [],
    revision: 1,
    createdAt: STAMP,
    updatedAt: STAMP,
    createdBy: HUMAN,
    ...fields,
  }
}

/**
 * A required executable criterion.
 * @param id - criterion id.
 * @param title - title.
 * @param required - whether it decides eligibility.
 * @returns the criterion.
 */
export function check(id: string, title: string, required = true): AcceptanceCriterion {
  return { id, title, required, kind: 'check', check: { argv: ['node', 'check.mjs'], timeoutMs: 1000, metrics: [] } }
}

/**
 * A constraint.
 * @param fields - fields to replace.
 * @returns the constraint.
 */
export function constraint(fields: Partial<MissionConstraint> = {}): MissionConstraint {
  return { id: 'k1', title: 'Work', metric: 'work', op: '<=', value: 100, hard: true, relativeToBaseline: false, ...fields }
}

/**
 * A candidate at a revision.
 * @param id - candidate id.
 * @param fields - fields to replace.
 * @returns the candidate.
 */
export function candidate(id: string, fields: Partial<SolutionCandidate> = {}): SolutionCandidate {
  return {
    id: brandString<CandidateId>(id),
    missionId: MISSION_ID,
    label: id,
    approach: '',
    executor: { kind: 'scripted', script: id },
    baseline: false,
    baseCommit: 'base',
    branch: `wish/mission/${id}`,
    worktreePath: `/repo/.wish/worktrees/${id}`,
    status: 'idle',
    sessionId: null,
    revision: `tree-${id}`,
    changedFiles: [],
    activity: { lastActivityAt: STAMP, lastEvent: '', currentTool: null, turns: 0 },
    revisionRequests: 0,
    error: null,
    createdAt: STAMP,
    updatedAt: STAMP,
    createdBy: HUMAN,
    ...fields,
  }
}

/**
 * A check result.
 * @param criterionId - criterion.
 * @param status - status.
 * @param metrics - reported metrics.
 * @returns the result.
 */
export function result(criterionId: string, status: CheckResult['status'], metrics: Record<string, number> = {}): CheckResult {
  return { criterionId, status, exitCode: status === 'passed' ? 0 : 1, signal: null, durationMs: 1, outputDigest: 'd', outputTail: '', metrics, note: null }
}

/**
 * A completed run of a candidate at its revision.
 * @param of - the candidate.
 * @param results - check results.
 * @param fields - fields to replace.
 * @returns the run.
 */
export function run(of: SolutionCandidate, results: CheckResult[], fields: Partial<VerificationRun> = {}): VerificationRun {
  return {
    id: brandString<VerificationRunId>(`run_${of.id}`),
    missionId: MISSION_ID,
    candidateId: of.id,
    baseCommit: 'base',
    revision: of.revision ?? 'none',
    status: 'completed',
    startedAt: STAMP,
    finishedAt: STAMP,
    environment: { platform: 'linux', arch: 'x64', node: 'v26', git: '2', hostDigest: 'h' },
    results,
    requestedBy: HUMAN,
    ...fields,
  }
}

/**
 * An annotation on a range.
 * @param excerpt - the anchored lines.
 * @param range - the range.
 * @returns the annotation.
 */
export function annotation(excerpt: string, range: { start: number; end: number } | null): ReviewAnnotation {
  return {
    id: brandString<AnnotationId>('ann_1'),
    missionId: MISSION_ID,
    candidateId: brandString<CandidateId>('a'),
    path: 'src/a.js',
    range,
    revision: 'tree-a',
    excerpt,
    fingerprint: sha256(excerpt),
    body: 'Explain this.',
    status: 'draft',
    batchId: null,
    author: HUMAN,
    createdAt: STAMP,
    updatedAt: STAMP,
    outdatedReason: null,
  }
}
