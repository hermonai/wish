/** A real mission service over JSON storage, local subprocesses, and a temporary Git repository. */
import { execFile } from 'node:child_process'
import { cp, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import * as Domains from '@deepseek-ai/dsh-storage-domain'
import * as JsonStorage from '@deepseek-ai/dsh-storage-json'
import LocalSubprocessRuntime from '@deepseek-ai/dsh-subprocess-local'
import { onTestFinished } from 'vitest'
import MissionService from '../src/index.ts'
import type { Config } from '../src/index.ts'
import type { AttentionItem, MissionBoard } from '../src/types.ts'

const execute = promisify(execFile)
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'reference-app')

/** Environment that isolates fixture Git commands from the developer's configuration. */
export const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'Fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'Fixture',
  GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
}

/**
 * Run Git in a fixture directory.
 * @param cwd - directory.
 * @param args - Git arguments.
 * @returns trimmed standard output.
 */
export async function git(cwd: string, ...args: string[]): Promise<string> {
  const result = await execute('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], { cwd, env: GIT_ENV })
  return result.stdout.trim()
}

/** A temporary workspace: a committed copy of the reference app and a storage root. */
export interface Workspace {
  readonly root: string
  readonly repository: string
  readonly storage: string
}

/**
 * Copy the reference app into a new Git repository with one commit.
 * @returns the workspace, removed when the test finishes.
 */
export async function workspace(): Promise<Workspace> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'wish-mission-')))
  onTestFinished(async () => { await rm(root, { recursive: true, force: true }) })
  const repository = join(root, 'repo')
  await cp(FIXTURE, repository, { recursive: true })
  await git(repository, 'init', '--quiet', '--initial-branch=main')
  await git(repository, 'add', '--all')
  await git(repository, 'commit', '--quiet', '-m', 'reference app')
  return { root, repository, storage: join(root, 'storage') }
}

/**
 * Start a mission service on a workspace's storage. Each call is a new Host
 * process from the service's point of view: only stored records survive.
 * @param space - the workspace.
 * @param config - service configuration.
 * @returns the service and its context, disposed when the test finishes.
 */
export async function startService(
  space: Workspace,
  config: Config = {},
): Promise<{ ctx: Context; missions: MissionService; stop: () => Promise<void> }> {
  const ctx = new Context()
  let stopped = false
  const stop = async (): Promise<void> => {
    if (stopped) return
    stopped = true
    await ctx.fiber.dispose()
  }
  onTestFinished(stop)
  await ctx.plugin(Storage)
  await ctx.plugin(JsonStorage, { root: space.storage })
  await ctx.plugin(Domains, { backend: 'json' })
  await ctx.plugin(LocalSubprocessRuntime)
  await ctx.plugin(MissionService, config)
  return { ctx, missions: ctx.missions, stop }
}

/**
 * Wait until the board satisfies a predicate.
 * @param missions - the service.
 * @param predicate - condition on the board.
 * @param timeoutMs - limit.
 * @returns the first board that satisfies it.
 */
export async function until(
  missions: MissionService,
  predicate: (board: MissionBoard) => boolean,
  timeoutMs = 20_000,
): Promise<MissionBoard> {
  const signal = AbortSignal.timeout(timeoutMs)
  for await (const board of missions.follow(signal)) {
    if (predicate(board)) return board
  }
  throw new Error('the board never reached the expected state')
}

/**
 * The open Inbox item of a kind for a candidate label prefix.
 * @param board - the board.
 * @param kind - item kind.
 * @param title - substring of the title.
 * @returns the item, if open.
 */
export function inboxItem(board: MissionBoard, kind: AttentionItem['kind'], title = ''): AttentionItem | undefined {
  return board.inbox.find(item => item.kind === kind && item.title.includes(title))
}
