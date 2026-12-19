/** Pure mission rules: lifecycle, eligibility, comparison, metrics, and annotation anchoring. */
import { describe, expect, it } from 'vitest'
import {
  ACTIVE_STATUSES, CLOSED_STATUSES, MISSION_TRANSITIONS, candidatePrompt, compareCandidates, derivedActiveStatus,
  evaluateEligibility, excerptOf, formatNumber, latestRun, parseMetrics, reanchor, revisionInstruction, satisfies, transitionRefusal,
} from '../src/domain.ts'
import { annotation, candidate, check, constraint, mission, result, run, STAMP } from './factories.ts'

const human = { kind: 'human', id: 'owner' } as const
const agent = { kind: 'agent', id: 'a' } as const

describe('lifecycle', () => {
  it('names every status as a source and only known statuses as targets', () => {
    const statuses = Object.keys(MISSION_TRANSITIONS)
    expect(statuses).toHaveLength(13)
    for (const targets of Object.values(MISSION_TRANSITIONS)) for (const to of targets) expect(statuses).toContain(to)
    expect(MISSION_TRANSITIONS.archived).toEqual([])
    expect(ACTIVE_STATUSES.some(status => CLOSED_STATUSES.includes(status))).toBe(false)
  })

  it('refuses transitions the table does not list', () => {
    expect(transitionRefusal(mission({ status: 'draft' }), 'completed', human, true, null)).toBe('a mission cannot move from draft to completed')
    expect(transitionRefusal(mission({ status: 'draft' }), 'ready', agent, false, null)).toBeUndefined()
  })

  it('lets only a human complete, and only with an eligible selection or a written exception', () => {
    const reviewed = mission({ status: 'review-required' })
    expect(transitionRefusal(reviewed, 'completed', agent, true, null)).toBe('only a human can complete a mission')
    expect(transitionRefusal(reviewed, 'completed', human, false, null)).toMatch(/select a candidate/)
    const selected = mission({ status: 'review-required', selectedCandidateId: candidate('a').id })
    expect(transitionRefusal(selected, 'completed', human, false, null)).toMatch(/does not satisfy/)
    expect(transitionRefusal(selected, 'completed', human, true, null)).toBeUndefined()
    expect(transitionRefusal(reviewed, 'completed', human, false, 'Shipped by hand after review.')).toBeUndefined()
  })

  it('derives the active status in priority order', () => {
    const idle = { verifying: false, openApprovals: 0, openClarifications: 0, runningAgents: 0, reviewable: 0 }
    expect(derivedActiveStatus(idle)).toBe('running')
    expect(derivedActiveStatus({ ...idle, reviewable: 1 })).toBe('review-required')
    expect(derivedActiveStatus({ ...idle, reviewable: 1, runningAgents: 1 })).toBe('running')
    expect(derivedActiveStatus({ ...idle, openClarifications: 1, reviewable: 1 })).toBe('waiting-for-input')
    expect(derivedActiveStatus({ ...idle, openApprovals: 1, openClarifications: 1 })).toBe('waiting-for-approval')
    expect(derivedActiveStatus({ ...idle, verifying: true, openApprovals: 1 })).toBe('verifying')
  })
})

describe('metrics', () => {
  it('reads WISH_METRIC lines, keeps the last value, and ignores malformed lines', () => {
    expect(parseMetrics([
      'noise',
      'WISH_METRIC work=10',
      '  WISH_METRIC work=12  ',
      'WISH_METRIC ratio=-1.5e2',
      'WISH_METRIC bad name=1',
      'WISH_METRIC nan=NaN',
      'WISH_METRIC empty=',
      'WISH_METRIC huge=1e999',
    ].join('\r\n'))).toEqual({ work: 12, ratio: -150 })
  })

  it('compares with every operator', () => {
    expect([satisfies(1, '<=', 1), satisfies(1, '>=', 2), satisfies(1, '<', 1), satisfies(2, '>', 1), satisfies(1, '==', 1)])
      .toEqual([true, false, false, true, true])
  })

  it('formats integers exactly and fractions compactly', () => {
    expect([formatNumber(3), formatNumber(1 / 3), formatNumber(0.5)]).toEqual(['3', '0.333333', '0.5'])
  })

  it('takes the latest completed run of the candidate', () => {
    const a = candidate('a')
    const older = run(a, [], { id: run(a, []).id, startedAt: '2026-01-01T00:00:00.000Z' })
    const newer = run(a, [], { startedAt: '2026-02-01T00:00:00.000Z' })
    const running = run(a, [], { status: 'running', startedAt: '2026-03-01T00:00:00.000Z' })
    const other = run(candidate('b'), [], { startedAt: '2026-04-01T00:00:00.000Z' })
    expect(latestRun([newer, older, running, other], a.id)).toBe(newer)
    expect(latestRun([older, newer], a.id)).toBe(newer)
    expect(latestRun([], a.id)).toBeUndefined()
  })
})

describe('eligibility', () => {
  it('is incomplete without evidence or with evidence for another revision', () => {
    const a = candidate('a')
    expect(evaluateEligibility(mission(), a, undefined, undefined).reasons[0]?.code).toBe('no-evidence')
    const stale = evaluateEligibility(mission(), { ...a, revision: 'tree-new' }, run(a, [result('c1', 'passed')]), undefined)
    expect(stale).toMatchObject({ eligibility: 'incomplete', reasons: [{ code: 'stale-evidence' }] })
    expect(evaluateEligibility(mission(), { ...a, revision: null }, run(a, []), undefined).eligibility).toBe('incomplete')
  })

  it('is eligible when required checks pass and hard constraints hold', () => {
    const a = candidate('a')
    const verdict = evaluateEligibility(mission({ constraints: [constraint()] }), a, run(a, [result('c1', 'passed', { work: 50 })]), undefined)
    expect(verdict).toEqual({ eligibility: 'eligible', reasons: [{ code: 'satisfied', message: expect.any(String) as string }] })
  })

  it('makes a failed required check or a violated hard constraint ineligible, whatever else holds', () => {
    const a = candidate('a')
    const criteria = [check('c1', 'Tests'), check('c2', 'Lint', false)]
    const failed = evaluateEligibility(mission({ acceptanceCriteria: criteria }), a, run(a, [result('c1', 'failed'), result('c2', 'passed')]), undefined)
    expect(failed).toMatchObject({ eligibility: 'ineligible', reasons: [{ code: 'required-failed', criterionId: 'c1' }] })
    const violated = evaluateEligibility(mission({ constraints: [constraint()] }), a, run(a, [result('c1', 'passed', { work: 101 })]), undefined)
    expect(violated).toMatchObject({ eligibility: 'ineligible', reasons: [{ code: 'hard-constraint-violated', message: 'Work: work = 101, required <= 100' }] })
  })

  it('ignores an optional failure and reports a soft violation without changing the verdict', () => {
    const a = candidate('a')
    const criteria = [check('c1', 'Tests'), check('c2', 'Lint', false)]
    const verdict = evaluateEligibility(
      mission({ acceptanceCriteria: criteria, constraints: [constraint({ hard: false })] }),
      a, run(a, [result('c1', 'passed', { work: 500 }), result('c2', 'failed')]), undefined,
    )
    expect(verdict.eligibility).toBe('eligible')
    expect(verdict.reasons.map(reason => reason.code)).toEqual(['soft-constraint-violated', 'satisfied'])
  })

  it('is inconclusive for an inconclusive required check, a missing metric, or a missing baseline', () => {
    const a = candidate('a')
    expect(evaluateEligibility(mission(), a, run(a, [result('c1', 'inconclusive')]), undefined).reasons[0]).toMatchObject({ code: 'required-inconclusive', message: 'Tests pass is inconclusive' })
    expect(evaluateEligibility(mission(), a, run(a, []), undefined).reasons[0]?.message).toBe('Tests pass is not-run')
    expect(evaluateEligibility(mission({ constraints: [constraint()] }), a, run(a, [result('c1', 'passed')]), undefined).reasons[0]?.code).toBe('metric-missing')
    const relative = mission({ constraints: [constraint({ relativeToBaseline: true, value: 0.5 })] })
    expect(evaluateEligibility(relative, a, run(a, [result('c1', 'passed', { work: 10 })]), undefined).reasons[0]?.code).toBe('baseline-missing')
    const base = candidate('base', { baseline: true })
    expect(evaluateEligibility(relative, a, run(a, [result('c1', 'passed', { work: 10 })]), run(base, [result('c1', 'passed')])).eligibility).toBe('inconclusive')
  })

  it('skips missing soft metrics and soft relative constraints without a baseline', () => {
    const a = candidate('a')
    const soft = mission({ constraints: [constraint({ hard: false }), constraint({ id: 'k2', hard: false, relativeToBaseline: true })] })
    expect(evaluateEligibility(soft, a, run(a, [result('c1', 'passed')]), undefined).eligibility).toBe('eligible')
    expect(evaluateEligibility(soft, a, run(a, [result('c1', 'passed', { work: 1 })]), undefined).eligibility).toBe('eligible')
  })

  it('scales a relative bound by the baseline measurement', () => {
    const a = candidate('a')
    const base = candidate('base', { baseline: true })
    const relative = mission({ constraints: [constraint({ relativeToBaseline: true, value: 0.5 })] })
    const baselineRun = run(base, [result('c1', 'passed', { work: 100 })])
    expect(evaluateEligibility(relative, a, run(a, [result('c1', 'passed', { work: 50 })]), baselineRun).eligibility).toBe('eligible')
    expect(evaluateEligibility(relative, a, run(a, [result('c1', 'passed', { work: 51 })]), baselineRun).reasons[0]?.message).toBe('Work: work = 51, required <= 50')
  })

  it('does not hold the baseline to a constraint that is relative to itself', () => {
    const base = candidate('base', { baseline: true })
    const relative = mission({ constraints: [constraint({ relativeToBaseline: true, value: 0.5 })] })
    const baselineRun = run(base, [result('c1', 'passed', { work: 100 })])
    expect(evaluateEligibility(relative, base, baselineRun, baselineRun).eligibility).toBe('eligible')
    expect(evaluateEligibility(relative, base, baselineRun, undefined).eligibility).toBe('eligible')
  })

  it('leaves a required manual criterion incomplete and ignores an optional one', () => {
    const a = candidate('a')
    const manual = { id: 'm1', title: 'Docs reviewed', required: true, kind: 'manual' } as const
    expect(evaluateEligibility(mission({ acceptanceCriteria: [manual] }), a, run(a, []), undefined))
      .toMatchObject({ eligibility: 'incomplete', reasons: [{ code: 'manual-unattested' }] })
    expect(evaluateEligibility(mission({ acceptanceCriteria: [{ ...manual, required: false }] }), a, run(a, []), undefined).eligibility).toBe('eligible')
  })
})

describe('comparison', () => {
  it('separates the baseline, hides cleaned candidates, and counts open annotations and line changes', () => {
    const base = candidate('base', { baseline: true })
    const a = candidate('a', { changedFiles: [{ path: 'x', status: 'modified', additions: 3, deletions: 1 }, { path: 'y', status: 'added', additions: 2, deletions: 0 }] })
    const b = candidate('b')
    const cleaned = candidate('c', { status: 'cleaned' })
    const notes = [
      { ...annotation('x', { start: 1, end: 1 }), candidateId: a.id },
      { ...annotation('x', { start: 1, end: 1 }), candidateId: a.id, status: 'resolved' as const },
      { ...annotation('x', { start: 1, end: 1 }), candidateId: a.id, status: 'outdated' as const },
    ]
    const comparison = compareCandidates(mission(), [base, a, b, cleaned], [run(base, [result('c1', 'passed')]), run(a, [result('c1', 'passed', { work: 3 })])], notes, STAMP)
    expect(comparison.baseline).toMatchObject({ label: 'base', eligibility: 'eligible' })
    expect(comparison.candidates.map(row => [
      row.label, row.eligibility, row.changedFiles, row.additions, row.deletions, row.openAnnotations,
    ]))
      .toEqual([['a', 'eligible', 2, 5, 1, 2], ['b', 'incomplete', 0, 0, 0, 0]])
    expect(comparison.candidates[0]).toMatchObject({ checks: { c1: 'passed' }, metrics: { work: 3 } })
    expect(compareCandidates(mission(), [a], [], [], STAMP).baseline).toBeNull()
  })
})

describe('annotations', () => {
  const text = ['one', 'two', 'three', 'four'].join('\n')

  it('excerpts inclusive line ranges and refuses ranges outside the text', () => {
    expect(excerptOf(text, { start: 2, end: 3 })).toBe('two\nthree')
    expect(excerptOf(text, { start: 0, end: 1 })).toBeUndefined()
    expect(excerptOf(text, { start: 3, end: 2 })).toBeUndefined()
    expect(excerptOf(text, { start: 4, end: 5 })).toBeUndefined()
  })

  it('keeps an annotation whose lines are unchanged and moves one whose lines occur exactly once elsewhere', () => {
    expect(reanchor(annotation('two\nthree', { start: 2, end: 3 }), text)).toEqual({ kind: 'unchanged' })
    expect(reanchor(annotation('two\nthree', { start: 2, end: 3 }), `zero\n${text}`)).toEqual({ kind: 'moved', range: { start: 3, end: 4 } })
    expect(reanchor(annotation('', null), 'anything')).toEqual({ kind: 'unchanged' })
  })

  it('outdates an annotation whose lines changed, repeat, or whose file is gone', () => {
    expect(reanchor(annotation('two\nthree', { start: 2, end: 3 }), 'one\nTWO\nthree')).toEqual({ kind: 'outdated', reason: 'the annotated lines changed' })
    expect(reanchor(annotation('two', { start: 2, end: 2 }), 'one\nzero\ntwo\ntwo')).toEqual({ kind: 'outdated', reason: 'the annotated lines now occur more than once' })
    expect(reanchor(annotation('two', { start: 2, end: 2 }), null)).toEqual({ kind: 'outdated', reason: 'the file no longer exists' })
  })
})

describe('agent text', () => {
  it('writes a revision request with locations, exact lines, and comments', () => {
    const notes = [annotation('two\nthree', { start: 2, end: 3 }), { ...annotation('two', { start: 2, end: 2 }), body: 'Rename.' }, { ...annotation('', null), body: 'Whole file.' }]
    expect(revisionInstruction(mission(), candidate('a'), notes)).toBe([
      'Review of candidate "a" for the mission "Faster primes".',
      'Mission objective: Count primes faster without changing the API.',
      '',
      'Address each of the 3 review comments below in this checkout, keep the public API unless a comment says otherwise, and keep every acceptance check passing.',
      '',
      '1. src/a.js:2-3',
      '```',
      'two\nthree',
      '```',
      'Explain this.',
      '',
      '2. src/a.js:2',
      '```',
      'two',
      '```',
      'Rename.',
      '',
      '3. src/a.js',
      'Whole file.',
    ].join('\n'))
  })

  it('writes the candidate prompt with its checkout, criteria, and constraints', () => {
    const full = mission({
      acceptanceCriteria: [check('c1', 'Tests'), check('c2', 'Lint', false), { id: 'm1', title: 'Docs', required: true, kind: 'manual' }],
      constraints: [constraint(), constraint({ id: 'k2', title: 'Speed', hard: false, relativeToBaseline: true, value: 0.5 })],
    })
    expect(candidatePrompt(full, candidate('a', { approach: 'Sieve.' }))).toBe([
      'You are working on one solution candidate ("a") of the engineering mission "Faster primes".',
      'Objective: Count primes faster without changing the API.',
      'Approach to explore: Sieve.',
      'Work only inside this checkout (/repo/.wish/worktrees/a); it is an isolated Git worktree on branch wish/mission/a. Do not commit, push, or merge.',
      '',
      'The Host verifies your work independently with these acceptance criteria:',
      '- required: Tests (`node check.mjs`)',
      '- optional: Lint (`node check.mjs`)',
      '- required: Docs',
      '',
      'Constraints:',
      '- hard: Work (work <= 100)',
      '- soft: Speed (work <= 0.5× baseline)',
      '',
      'When you finish, summarize what you changed and why. Ask the user if a requirement is ambiguous.',
    ].join('\n'))
    expect(candidatePrompt(mission({ acceptanceCriteria: [] }), candidate('a'))).not.toMatch(/acceptance criteria|Constraints/)
  })
})
