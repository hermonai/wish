/**
 * JSON validation of every durable mission record and of the data-only agent
 * scripts read from repositories. Stored records are authoritative, so a
 * record that fails its schema rejects the domain open instead of being skipped.
 * @module @deepseek-ai/dsh-mission/schema
 */

import { z } from 'zod'
import type { ZodType } from 'zod'
import { domainTable, defineDomain } from '@deepseek-ai/dsh-storage-domain'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  AttentionId,
  AttentionItem,
  AnnotationId,
  CandidateId,
  EngineeringMission,
  MissionId,
  ReviewAnnotation,
  ReviewBatch,
  ReviewBatchId,
  ScriptedAgent,
  SolutionCandidate,
  VerificationRun,
  VerificationRunId,
} from './types.ts'

const iso = z.string().min(1)

/** A non-empty stored identifier read as its branded type. */
function brandedId<T extends string>(): ZodType<T> {
  return z.string().min(1).transform((value): T => value as T)
}
const missionId = brandedId<MissionId>()
const candidateId = brandedId<CandidateId>()
const sessionId = brandedId<SessionId>()
const actor = z.object({ kind: z.enum(['human', 'agent', 'system']), id: z.string().min(1) }).strict()
const statusSchema = z.enum([
  'draft', 'planning', 'ready', 'running', 'waiting-for-input', 'waiting-for-approval', 'blocked',
  'verifying', 'review-required', 'completed', 'failed', 'cancelled', 'archived',
])
const metricName = z.string().regex(/^[a-z][a-z0-9_.-]*$/i)
const metricSpec = z.object({
  name: metricName,
  unit: z.string().exactOptional(),
  higherIsBetter: z.boolean().exactOptional(),
}).strict()
const check = z.object({
  argv: z.array(z.string().min(1)).min(1),
  timeoutMs: z.number().int().positive(),
  metrics: z.array(metricSpec),
}).strict()
const criterion = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  required: z.boolean(),
  kind: z.enum(['check', 'manual']),
  check: check.exactOptional(),
}).strict().refine(value => (value.kind === 'check') === (value.check !== undefined), 'a check criterion carries exactly one check')
const constraint = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  metric: metricName,
  op: z.enum(['<=', '>=', '<', '>', '==']),
  value: z.number().finite(),
  hard: z.boolean(),
  relativeToBaseline: z.boolean(),
}).strict()

const missionSchema: ZodType<EngineeringMission> = z.object({
  id: missionId,
  schemaVersion: z.literal(1),
  title: z.string().min(1),
  objective: z.string().min(1),
  repositoryRoot: z.string().min(1),
  baseCommit: z.string().regex(/^[0-9a-f]{40,64}$/),
  baseRef: z.string().min(1),
  acceptanceCriteria: z.array(criterion),
  constraints: z.array(constraint),
  knowledgeReferences: z.array(z.object({
    id: z.string().min(1), title: z.string().min(1), uri: z.string().min(1), revision: z.string().nullable(),
  }).strict()),
  verificationPolicy: z.object({ independent: z.literal(true), requireCurrentRevision: z.literal(true) }).strict(),
  budget: z.object({ maxCandidates: z.number().int().positive(), maxConcurrentAgents: z.number().int().positive() }).strict(),
  status: statusSchema,
  selectedCandidateId: candidateId.nullable(),
  completionException: z.string().nullable(),
  history: z.array(z.object({
    from: statusSchema.nullable(), to: statusSchema, at: iso, actor, reason: z.string(), revision: z.number().int().positive(),
  }).strict()),
  revision: z.number().int().positive(),
  createdAt: iso,
  updatedAt: iso,
  createdBy: actor,
}).strict()

const executor = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('session'), agentPreset: z.string().min(1).nullable() }).strict(),
  z.object({ kind: z.literal('scripted'), script: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/i) }).strict(),
  z.object({ kind: z.literal('baseline') }).strict(),
])

const candidateSchema: ZodType<SolutionCandidate> = z.object({
  id: candidateId,
  missionId,
  label: z.string().min(1),
  approach: z.string(),
  executor,
  baseline: z.boolean(),
  baseCommit: z.string().min(1),
  branch: z.string().min(1),
  worktreePath: z.string().min(1),
  status: z.enum(['creating', 'ready', 'running', 'waiting', 'idle', 'failed', 'cancelled', 'selected', 'rejected', 'cleaned']),
  sessionId: sessionId.nullable(),
  revision: z.string().nullable(),
  changedFiles: z.array(z.object({
    path: z.string().min(1),
    status: z.enum(['added', 'modified', 'deleted', 'renamed']),
    additions: z.number().int().nonnegative(),
    deletions: z.number().int().nonnegative(),
  }).strict()),
  activity: z.object({
    lastActivityAt: z.string().nullable(),
    lastEvent: z.string().nullable(),
    currentTool: z.string().nullable(),
    turns: z.number().int().nonnegative(),
  }).strict(),
  revisionRequests: z.number().int().nonnegative(),
  error: z.string().nullable(),
  createdAt: iso,
  updatedAt: iso,
  createdBy: actor,
}).strict()

const checkStatus = z.enum(['passed', 'failed', 'skipped', 'blocked', 'not-run', 'inconclusive'])
const runSchema: ZodType<VerificationRun> = z.object({
  id: brandedId<VerificationRunId>(),
  missionId,
  candidateId,
  baseCommit: z.string().min(1),
  revision: z.string().min(1),
  status: z.enum(['running', 'completed', 'interrupted']),
  startedAt: iso,
  finishedAt: z.string().nullable(),
  environment: z.object({
    platform: z.string(), arch: z.string(), node: z.string(), git: z.string(), hostDigest: z.string(),
  }).strict(),
  results: z.array(z.object({
    criterionId: z.string().min(1),
    status: checkStatus,
    exitCode: z.number().int().nullable(),
    signal: z.string().nullable(),
    durationMs: z.number().nonnegative(),
    outputDigest: z.string().nullable(),
    outputTail: z.string(),
    metrics: z.record(z.string(), z.number()),
    note: z.string().nullable(),
  }).strict()),
  requestedBy: actor,
}).strict()

const range = z.object({ start: z.number().int().positive(), end: z.number().int().positive() }).strict()
const annotationSchema: ZodType<ReviewAnnotation> = z.object({
  id: brandedId<AnnotationId>(),
  missionId,
  candidateId,
  path: z.string().min(1),
  range: range.nullable(),
  revision: z.string().min(1),
  excerpt: z.string(),
  fingerprint: z.string().min(1),
  body: z.string().min(1),
  status: z.enum(['draft', 'submitted', 'resolved', 'outdated']),
  batchId: brandedId<ReviewBatchId>().nullable(),
  author: actor,
  createdAt: iso,
  updatedAt: iso,
  outdatedReason: z.string().nullable(),
}).strict()

const batchSchema: ZodType<ReviewBatch> = z.object({
  id: brandedId<ReviewBatchId>(),
  missionId,
  candidateId,
  annotationIds: z.array(brandedId<AnnotationId>()),
  revisionBefore: z.string().min(1),
  revisionAfter: z.string().nullable(),
  instruction: z.string().min(1),
  deliveredTo: z.enum(['session', 'script']),
  sentAt: iso,
  author: actor,
}).strict()

const attentionSchema: ZodType<AttentionItem> = z.object({
  id: brandedId<AttentionId>(),
  key: z.string().min(1),
  kind: z.enum([
    'approval-requested', 'clarification-required', 'budget-exceeded', 'verification-failed', 'conflict-detected',
    'candidate-ready', 'review-requested', 'environment-unavailable', 'mission-blocked',
  ]),
  missionId,
  candidateId: candidateId.nullable(),
  sessionId: sessionId.nullable(),
  priority: z.enum(['high', 'normal', 'low']),
  status: z.enum(['open', 'resolved', 'dismissed']),
  title: z.string().min(1),
  detail: z.string(),
  why: z.string(),
  options: z.array(z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    effect: z.string(),
    reversible: z.boolean(),
    mode: z.enum(['route', 'answer']),
  }).strict()),
  occurrences: z.number().int().positive(),
  createdAt: iso,
  updatedAt: iso,
  resolution: z.object({
    at: iso, by: actor, optionId: z.string().nullable(), evidence: z.string(),
  }).strict().nullable(),
}).strict()

/**
 * The durable mission store: one document per record so a large mission
 * rewrites only what changed. Version 1 is the first released format.
 */
export const missionDomain = defineDomain({
  name: 'wish_missions',
  version: 1,
  layout: 'per-record',
  tables: {
    missions: domainTable<MissionId, EngineeringMission>(missionSchema),
    candidates: domainTable<CandidateId, SolutionCandidate>(candidateSchema),
    runs: domainTable<VerificationRunId, VerificationRun>(runSchema),
    annotations: domainTable<AnnotationId, ReviewAnnotation>(annotationSchema),
    batches: domainTable<ReviewBatchId, ReviewBatch>(batchSchema),
    attention: domainTable<AttentionId, AttentionItem>(attentionSchema),
  },
})

const scriptPath = z.string().min(1).refine(
  path => !path.startsWith('/') && !path.split(/[\\/]/).includes('..') && !path.split(/[\\/]/).includes('.git'),
  'script paths stay inside the checkout and outside .git',
)
const step = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('say'), text: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('ask'), question: z.string().min(1), options: z.array(z.string().min(1)).min(1) }).strict(),
  z.object({ kind: z.literal('edit'), path: scriptPath, find: z.string().min(1), replace: z.string() }).strict(),
  z.object({ kind: z.literal('write'), path: scriptPath, content: z.string() }).strict(),
])

/** Validation of `.wish/agents/<name>.json`. */
export const scriptedAgentSchema: ZodType<ScriptedAgent> = z.object({
  schema: z.literal('wish.scripted-agent/v1'),
  description: z.string(),
  steps: z.array(step),
  revisions: z.array(z.array(step)).exactOptional(),
}).strict()
