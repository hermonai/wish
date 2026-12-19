import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import MissionService from '@deepseek-ai/dsh-mission'
import Storage from '@deepseek-ai/dsh-storage'
import * as Domains from '@deepseek-ai/dsh-storage-domain'
import * as JsonStorage from '@deepseek-ai/dsh-storage-json'
import LocalSubprocessRuntime from '@deepseek-ai/dsh-subprocess-local'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { expect, it, onTestFinished, vi } from 'vitest'
import MissionPanelController from '../src/index.ts'
import type { AttentionId, MissionBoard, MissionDetail, MissionId } from '../src/types.ts'

const execute = promisify(execFile)
const signal = AbortSignal.timeout(60_000)
const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'Fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'Fixture',
  GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await execute('git', ['-c', 'commit.gpgsign=false', ...args], { cwd, env: GIT_ENV })).stdout.trim()
}

/** A repository whose check passes once `value.txt` reads `fixed`, and a scripted agent that writes it. */
async function project(): Promise<{ repository: string; storage: string }> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'wish-mission-panel-')))
  onTestFinished(async () => { await rm(root, { recursive: true, force: true }) })
  const repository = join(root, 'repo')
  await mkdir(join(repository, '.wish', 'agents'), { recursive: true })
  await writeFile(join(repository, 'value.txt'), 'broken\n')
  await writeFile(join(repository, 'check.mjs'), "import { readFileSync } from 'node:fs'\nprocess.exit(readFileSync('value.txt', 'utf8').trim() === 'fixed' ? 0 : 1)\n")
  await writeFile(join(repository, '.wish', 'agents', 'fix.json'), JSON.stringify({
    schema: 'wish.scripted-agent/v1',
    description: 'Writes the expected value.',
    steps: [{ kind: 'write', path: 'value.txt', content: 'fixed\n' }],
  }))
  await git(repository, 'init', '--quiet', '--initial-branch=main')
  await git(repository, 'add', '--all')
  await git(repository, 'commit', '--quiet', '-m', 'fixture')
  return { repository, storage: join(root, 'storage') }
}

async function start(storage: string): Promise<{ ctx: Context; panel: MissionPanelController }> {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await ctx.plugin(Storage)
  await ctx.plugin(JsonStorage, { root: storage })
  await ctx.plugin(Domains, { backend: 'json' })
  await ctx.plugin(LocalSubprocessRuntime)
  await ctx.plugin(MissionService)
  await ctx.plugin(MissionPanelController)
  return { ctx, panel: ctx.missionPanel }
}

async function first<T>(stream: AsyncIterable<T>, predicate: (value: T) => boolean): Promise<T> {
  for await (const value of stream) if (predicate(value)) return value
  throw new Error('the stream ended first')
}

it('drives a mission through the Remote and reports service refusals as mission failures', { timeout: 60_000 }, async () => {
  const space = await project()
  const { panel } = await start(space.storage)
  const missionId = await panel.create({
    title: 'Fix the value',
    objective: 'Make the check pass.',
    repository: space.repository,
    acceptanceCriteria: [{ title: 'Check', argv: [process.execPath, 'check.mjs'] }],
  }, signal)

  const board: MissionBoard = await first(panel.follow(signal), current => current.missions.some(mission => mission.id === missionId))
  expect(board.missions[0]).toMatchObject({ title: 'Fix the value', status: 'ready' })

  const candidateId = await panel.addCandidate({ missionId, label: 'Fixer', approach: 'Write it', executor: { kind: 'scripted', script: 'fix' } }, signal)
  await panel.start(candidateId, signal)
  const idle: MissionDetail | null = await first(panel.watch(missionId, signal), detail => detail?.candidates[0]?.status === 'idle')
  expect(idle?.candidates[0]?.changedFiles.map(file => file.path)).toEqual(['value.txt'])

  expect(await panel.verify(missionId, null, signal)).toBe(1)
  const diff = await panel.fileDiff(candidateId, 'value.txt', signal)
  expect([diff.baseText, diff.candidateText]).toEqual(['broken\n', 'fixed\n'])

  const annotationId = await panel.annotate({ candidateId, path: 'value.txt', range: { start: 1, end: 1 }, body: 'Keep this value.' }, signal)
  await panel.settleAnnotation(annotationId, 'deleted')

  await panel.select(missionId, candidateId, null)
  const integration = await panel.prepareIntegration(missionId, signal)
  expect(integration.branch).toBe(idle?.candidates[0]?.branch)
  await panel.transition({ missionId, to: 'completed', reason: 'Done', expectedRevision: null, exception: null })

  const stale = await panel.transition({ missionId, to: 'archived', reason: 'Old view', expectedRevision: 1, exception: null }).catch((error: unknown) => error)
  expect(stale).toBeInstanceOf(RemoteError)
  expect(stale).toMatchObject({ code: 'mission/failed', details: { reason: 'MISSION_CONFLICT' } })
  await panel.transition({ missionId, to: 'archived', reason: 'Filed', expectedRevision: null, exception: null })
  await panel.cleanup(candidateId, false, signal)
  expect(await git(space.repository, 'show', `${integration.branch}:value.txt`)).toBe('fixed')
})

it('streams null for a mission that does not exist and passes non-mission failures through', { timeout: 30_000 }, async () => {
  const space = await project()
  const { ctx, panel } = await start(space.storage)
  const missing = new AbortController()
  for await (const detail of panel.watch(brandString<MissionId>('mission-missing'), missing.signal)) {
    expect(detail).toBeNull()
    missing.abort()
  }
  await expect(panel.answer(brandString<AttentionId>('attention-missing'), null)).rejects.toMatchObject({ code: 'mission/failed', details: { reason: 'MISSION_NOT_FOUND' } })
  const failure = new Error('storage offline')
  vi.spyOn(ctx.missions, 'create').mockRejectedValueOnce(failure)
  await expect(panel.create({ title: 'x', objective: 'y', repository: space.repository, acceptanceCriteria: [] }, signal)).rejects.toBe(failure)
})
