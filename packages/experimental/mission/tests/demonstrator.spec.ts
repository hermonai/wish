/**
 * Reference demonstrator: one mission, a baseline, and three scripted
 * candidates in real Git worktrees, verified by real checks, through a
 * clarification, a failed check, a review round, a Host restart, selection,
 * and cleanup that preserves a person's work. Scripted candidates replay data
 * files; no model runs, and every record says so through its executor.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import type { CandidateId, MissionActor, MissionDetail, SolutionCandidate } from '../src/types.ts'
import { git, inboxItem, startService, until, workspace } from './harness.ts'

const OWNER: MissionActor = { kind: 'human', id: 'owner' }

const signal = AbortSignal.timeout(110_000)

function byLabel(detail: MissionDetail, label: string): SolutionCandidate {
  const found = detail.candidates.find(candidate => candidate.label === label)
  if (found === undefined) throw new Error(`no candidate ${label}`)
  return found
}

it('runs the reference mission from creation to a selected, cleaned-up result', { timeout: 120_000 }, async () => {
  const space = await workspace()
  let host = await startService(space)
  const node = process.execPath

  // 1. A mission with executable acceptance criteria and a hard constraint relative to the baseline.
  const mission = await host.missions.create({
    title: 'Faster prime counting',
    objective: 'Make countPrimes at least twice as efficient without changing its public API or the report accessibility.',
    repository: space.repository,
    acceptanceCriteria: [
      { title: 'Unit tests pass', argv: [node, 'checks/test.mjs'] },
      { title: 'Report stays accessible', argv: [node, 'checks/a11y.mjs'] },
      { title: 'Benchmark', argv: [node, 'checks/bench.mjs'], metrics: [{ name: 'work_units', unit: 'iterations', higherIsBetter: false }] },
    ],
    constraints: [{ title: 'At most half the baseline work', metric: 'work_units', op: '<=', value: 0.5, relativeToBaseline: true }],
    budget: { maxCandidates: 3, maxConcurrentAgents: 3 },
  }, OWNER, signal)
  expect(mission.status).toBe('ready')
  expect(mission.baseCommit).toBe(await git(space.repository, 'rev-parse', 'HEAD'))

  // 2. A baseline and three candidates, each in its own worktree and branch.
  await host.missions.createCandidate({ missionId: mission.id, label: 'Baseline', approach: 'Unchanged code', executor: { kind: 'baseline' } }, OWNER, signal)
  const a = await host.missions.createCandidate({ missionId: mission.id, label: 'Candidate A', approach: 'Algorithmic: bound trial division', executor: { kind: 'scripted', script: 'algorithm' } }, OWNER, signal)
  const b = await host.missions.createCandidate({ missionId: mission.id, label: 'Candidate B', approach: 'Caching', executor: { kind: 'scripted', script: 'caching' } }, OWNER, signal)
  const c = await host.missions.createCandidate({ missionId: mission.id, label: 'Candidate C', approach: 'Alternative: sieve', executor: { kind: 'scripted', script: 'alternative' } }, OWNER, signal)
  const worktrees = await git(space.repository, 'worktree', 'list', '--porcelain')
  for (const candidate of [a, b, c]) {
    expect(worktrees).toContain(`worktree ${candidate.worktreePath}`)
    expect(worktrees).toContain(`branch refs/heads/${candidate.branch}`)
  }
  expect(await git(space.repository, 'status', '--porcelain')).toBe('')
  await expect(host.missions.createCandidate({ missionId: mission.id, label: 'Candidate D', approach: '', executor: { kind: 'scripted', script: 'algorithm' } }, OWNER, signal))
    .rejects.toMatchObject({ code: 'MISSION_BUDGET_EXCEEDED' })
  expect(inboxItem(host.missions.board(), 'budget-exceeded', 'Candidate limit')?.occurrences).toBe(1)

  // 3. Parallel execution; candidate A stops on a clarification only a person can answer.
  for (const candidate of [a, b, c]) await host.missions.start(candidate.id, OWNER, signal)
  let board = await until(host.missions, current => inboxItem(current, 'clarification-required') !== undefined)
  const question = inboxItem(board, 'clarification-required', 'Candidate A')
  expect(question?.options.map(option => option.label)).toEqual(['Yes, keep the current contract', 'No, return 0 instead'])
  board = await until(host.missions, current => current.missions[0]?.status === 'waiting-for-input')
  await host.missions.answer(question!.id, { optionId: 'option-1' }, OWNER)
  board = await until(host.missions, current => current.missions[0]?.runningAgents === 0
    && current.inbox.filter(item => item.kind === 'candidate-ready').length === 3)
  const settled = host.missions.detail(mission.id)
  expect(settled.candidates.filter(candidate => !candidate.baseline).map(candidate => [candidate.label, candidate.status])).toEqual([
    ['Candidate A', 'idle'], ['Candidate B', 'idle'], ['Candidate C', 'idle'],
  ])
  expect(settled.mission.history.map(entry => entry.to)).toContain('waiting-for-input')
  expect(await git(space.repository, 'status', '--porcelain')).toBe('')

  // 4. Independent verification against the baseline; B fails a test, C fails accessibility.
  await host.missions.verify(mission.id, null, OWNER, signal)
  let detail = host.missions.detail(mission.id)
  const rows = Object.fromEntries(detail.comparison.candidates.map(row => [row.label, row]))
  expect(detail.comparison.baseline?.metrics.work_units).toBeGreaterThan(1_000_000)
  expect(rows['Candidate A']).toMatchObject({ eligibility: 'eligible', checks: { c1: 'passed', c2: 'passed', c3: 'passed' } })
  expect(rows['Candidate B']).toMatchObject({ eligibility: 'ineligible', checks: { c1: 'failed' } })
  expect(rows['Candidate C']).toMatchObject({ eligibility: 'ineligible', checks: { c1: 'passed', c2: 'failed' } })
  expect(rows['Candidate C']?.metrics.work_units).toBeLessThan(rows['Candidate A']!.metrics.work_units!)
  for (const run of detail.runs) {
    expect(run).toMatchObject({ status: 'completed', baseCommit: mission.baseCommit, environment: { node: process.version } })
    expect(run.revision).toBe(detail.candidates.find(candidate => candidate.id === run.candidateId)?.revision)
    for (const result of run.results) expect(result.outputDigest).toMatch(/^[0-9a-f]{64}$/)
  }
  board = host.missions.board()
  expect(board.inbox.filter(item => item.kind === 'verification-failed').map(item => item.title).sort())
    .toEqual(['Candidate B failed a mandatory check', 'Candidate C failed a mandatory check'])
  expect(inboxItem(board, 'review-requested')?.title).toBe('1 candidate is eligible for selection')
  expect(board.inbox.some(item => item.kind === 'candidate-ready')).toBe(false)
  expect(board.missions[0]?.status).toBe('review-required')
  await expect(host.missions.select(mission.id, b.id, OWNER, null)).rejects.toMatchObject({ code: 'MISSION_TRANSITION_REFUSED' })

  // 5. A review comment anchored to B's off-by-one; the batch goes to B's agent, which revises.
  const bDiff = await host.missions.fileDiff(b.id, 'src/primes.js', signal)
  const lines = bDiff.candidateText!.split('\n')
  const line = lines.findIndex(text => text.includes('limit - 1')) + 1
  const comment = await host.missions.annotate({ candidateId: b.id, path: 'src/primes.js', range: { start: line, end: line }, body: 'This skips the last candidate below the limit.' }, OWNER, signal)
  expect(comment).toMatchObject({ status: 'draft', excerpt: lines[line - 1] })
  const batch = await host.missions.submitReview(b.id, OWNER, signal)
  expect(batch.instruction).toContain(`src/primes.js:${line}`)
  expect(batch.deliveredTo).toBe('script')
  await until(host.missions, () => host.missions.detail(mission.id).candidates.find(candidate => candidate.id === b.id)?.status === 'idle')
  detail = host.missions.detail(mission.id)
  expect(detail.annotations.find(annotation => annotation.id === comment.id)).toMatchObject({ status: 'outdated', outdatedReason: 'the annotated lines changed' })
  expect(detail.batches[0]?.revisionAfter).toBe(byLabel(detail, 'Candidate B').revision)
  expect(detail.comparison.candidates.find(row => row.label === 'Candidate B')?.eligibility).toBe('incomplete')
  await host.missions.verify(mission.id, [b.id], OWNER, signal)
  detail = host.missions.detail(mission.id)
  expect(detail.comparison.candidates.find(row => row.label === 'Candidate B')?.eligibility).toBe('eligible')
  expect(inboxItem(host.missions.board(), 'verification-failed', 'Candidate B')).toBeUndefined()

  // 6. A Host restart: records, evidence, and the Inbox survive; nothing claims to still be running.
  await host.stop()
  host = await startService(space)
  detail = host.missions.detail(mission.id)
  expect(detail.mission.status).toBe('review-required')
  expect(detail.comparison.candidates.map(row => [row.label, row.eligibility])).toEqual([
    ['Candidate A', 'eligible'], ['Candidate B', 'eligible'], ['Candidate C', 'ineligible'],
  ])
  expect(detail.candidates.every(candidate => candidate.status !== 'running' && candidate.status !== 'waiting')).toBe(true)

  // 7. Rejection, selection, and completion by a person.
  await host.missions.answer(inboxItem(host.missions.board(), 'verification-failed', 'Candidate C')!.id, { optionId: 'reject' }, OWNER)
  expect(byLabel(host.missions.detail(mission.id), 'Candidate C').status).toBe('rejected')
  await expect(host.missions.select(mission.id, a.id, { kind: 'agent', id: 'a' }, null)).rejects.toMatchObject({ code: 'MISSION_TRANSITION_REFUSED' })
  await host.missions.select(mission.id, a.id, OWNER, null)
  expect(inboxItem(host.missions.board(), 'review-requested')).toBeUndefined()
  const integration = await host.missions.prepareIntegration(mission.id, signal)
  expect(integration).toEqual({ branch: a.branch, commit: await git(space.repository, 'rev-parse', a.branch), command: `git merge --no-ff ${a.branch}` })
  expect(await git(space.repository, 'rev-parse', 'main')).toBe(mission.baseCommit)

  // 8. Cleanup refuses to discard a person's edit in a checkout, then preserves it on the branch.
  await writeFile(join(c.worktreePath, 'NOTES.md'), 'my notes\n')
  await expect(host.missions.cleanup(c.id, { preserveUnrecorded: false }, OWNER, signal)).rejects.toMatchObject({ code: 'MISSION_CONFLICT' })
  expect(await readFile(join(c.worktreePath, 'NOTES.md'), 'utf8')).toBe('my notes\n')
  expect(inboxItem(host.missions.board(), 'conflict-detected', 'Candidate C')).toBeDefined()
  await host.missions.cleanup(c.id, { preserveUnrecorded: true }, OWNER, signal)
  expect(await git(space.repository, 'show', `${c.branch}:NOTES.md`)).toBe('my notes')
  expect(await git(space.repository, 'worktree', 'list', '--porcelain')).not.toContain(c.worktreePath)
  expect(inboxItem(host.missions.board(), 'conflict-detected', 'Candidate C')).toBeUndefined()

  const completed = await host.missions.transition(mission.id, 'completed', 'Candidate A selected', OWNER)
  expect(completed.status).toBe('completed')
  expect(completed.selectedCandidateId).toBe(a.id)
  expect(host.missions.board().inbox).toEqual([])
  expect(completed.history.every(entry => entry.revision > 0 && entry.actor !== undefined)).toBe(true)
  const scripted: CandidateId[] = [a.id, b.id, c.id]
  for (const candidate of host.missions.detail(mission.id).candidates.filter(candidate => scripted.includes(candidate.id))) {
    expect(candidate.executor.kind).toBe('scripted')
  }
})
