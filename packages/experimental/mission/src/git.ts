/**
 * Git and check execution for missions through the mounted subprocess
 * provider. Every command is a literal argv, never shell-interpreted, with a
 * deadline and bounded collected output. These commands run on behalf of the
 * human who created the mission, so they are not confined to an Agent's
 * sandbox policy; every path they write is a mission-owned worktree.
 * @module @deepseek-ai/dsh-mission/git
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { SubprocessCollectedOutputs } from '@deepseek-ai/dsh-subprocess'
import { deadline, timeoutOf } from '@deepseek-ai/dsh-timeout'
import { MissionError } from './error.ts'
import type { ChangedFile } from './types.ts'

/** Process limits owned by the mission service configuration. */
export interface ProcessLimits {
  readonly gitCommand: string
  readonly gitTimeoutMs: number
  readonly graceMs: number
  readonly maxOutputBytes: number
}

/** Clear inherited repository selectors so every command addresses the directory it runs in. */
const GIT_ENV: NodeJS.ProcessEnv = Object.fromEntries([
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT',
  'GIT_CEILING_DIRECTORIES', 'GIT_PREFIX', 'GIT_REPLACE_REF_BASE',
].map(key => [key, undefined]))

/** Outcome of one finished command. */
export interface CommandOutcome {
  readonly exitCode: number | null
  readonly signal: string | null
  readonly stdout: string
  readonly stderr: string
  /** True when either stream exceeded the collection bound and lost its head. */
  readonly truncated: boolean
  readonly durationMs: number
  readonly timedOut: boolean
}

/**
 * Run one argv to completion and collect both streams within `maxBytes` each.
 * A timeout terminates the process and reports `timedOut` instead of throwing;
 * caller cancellation propagates.
 * @param ctx - context holding the subprocess provider.
 * @param argv - program and literal arguments.
 * @param cwd - working directory.
 * @param options - deadline, collection bound, grace period, and extra environment.
 * @param signal - caller cancellation.
 * @returns the exit facts and collected output.
 */
export async function runProcess(
  ctx: Context,
  argv: readonly [string, ...string[]],
  cwd: string,
  options: { readonly timeoutMs: number; readonly maxBytes: number; readonly graceMs: number; readonly env?: NodeJS.ProcessEnv },
  signal: AbortSignal,
): Promise<CommandOutcome> {
  using timeout = deadline(signal, options.timeoutMs, 'MISSION_TIMEOUT')
  const started = performance.now()
  const program = await ctx.subprocess.resolveExecutable(argv[0], undefined, timeout.signal)
  const child = ctx.subprocess.spawn({
    argv: [program, ...argv.slice(1)],
    cwd,
    env: { ...GIT_ENV, GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', ...options.env },
    signal: timeout.signal,
    graceMs: options.graceMs,
    stdio: { stdin: 'ignore', stdout: { maxBytes: options.maxBytes }, stderr: { maxBytes: options.maxBytes } },
  })
  try {
    const outcome = await child.done.catch((error: unknown) => {
      if (timeoutOf(timeout.signal, 'MISSION_TIMEOUT') !== undefined) return { exitCode: null, signal: 'SIGTERM' as const }
      throw error
    })
    signal.throwIfAborted()
    // The spawn spec above collects both streams.
    const collected = child.collected as Required<SubprocessCollectedOutputs>
    const stdout = collected.stdout.readFrom(0)
    const stderr = collected.stderr.readFrom(0)
    return {
      exitCode: outcome.exitCode,
      signal: outcome.signal,
      stdout: stdout.text,
      stderr: stderr.text,
      truncated: stdout.lossy || stderr.lossy,
      durationMs: Math.round(performance.now() - started),
      timedOut: timeoutOf(timeout.signal, 'MISSION_TIMEOUT') !== undefined,
    }
  } finally {
    child.terminate()
    await child.waitForExit()
  }
}

/** Git runner bound to one configuration and context. */
export class Git {
  /**
   * @param ctx - context holding the subprocess provider.
   * @param limits - command and output limits.
   */
  constructor(private readonly ctx: Context, private readonly limits: ProcessLimits) {}

  /**
   * Run Git and require an allowed exit status.
   * @param cwd - directory the command addresses.
   * @param args - Git arguments.
   * @param signal - caller cancellation.
   * @param options - allowed statuses and extra environment.
   * @returns the outcome.
   * @throws {MissionError} `MISSION_COMMAND_FAILED`, or `MISSION_TIMEOUT`.
   */
  async run(
    cwd: string,
    args: readonly string[],
    signal: AbortSignal,
    options: { readonly allowed?: readonly number[]; readonly env?: NodeJS.ProcessEnv } = {},
  ): Promise<CommandOutcome> {
    const outcome = await runProcess(this.ctx, [this.limits.gitCommand, ...args], cwd, {
      timeoutMs: this.limits.gitTimeoutMs,
      maxBytes: this.limits.maxOutputBytes,
      graceMs: this.limits.graceMs,
      ...options.env === undefined ? {} : { env: options.env },
    }, signal)
    if (outcome.timedOut) {
      throw new MissionError(`git ${args[0] ?? ''} exceeded ${this.limits.gitTimeoutMs}ms; inspect the repository before retrying`, 'MISSION_TIMEOUT')
    }
    if (outcome.exitCode === null || !(options.allowed ?? [0]).includes(outcome.exitCode)) {
      throw new MissionError(`git ${args.join(' ')} failed (${outcome.signal ?? outcome.exitCode}): ${outcome.stderr.trim()}`, 'MISSION_COMMAND_FAILED')
    }
    if (outcome.truncated) {
      throw new MissionError(`git ${args[0] ?? ''} output exceeded ${this.limits.maxOutputBytes} bytes`, 'MISSION_COMMAND_FAILED')
    }
    return outcome
  }

  /**
   * The top-level directory of the repository containing `dir`.
   * @param dir - any directory inside a work tree.
   * @param signal - caller cancellation.
   * @returns the absolute top-level path.
   */
  async topLevel(dir: string, signal: AbortSignal): Promise<string> {
    return (await this.run(dir, ['rev-parse', '--show-toplevel'], signal)).stdout.trim()
  }

  /**
   * Resolve a revision to a full commit id.
   * @param root - repository directory.
   * @param ref - revision expression.
   * @param signal - caller cancellation.
   * @returns the commit object name.
   */
  async commit(root: string, ref: string, signal: AbortSignal): Promise<string> {
    if (ref.startsWith('-')) throw new MissionError(`revision ${JSON.stringify(ref)} must not start with "-"`, 'MISSION_INVALID_ARGUMENT')
    return (await this.run(root, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`], signal)).stdout.trim()
  }

  /**
   * Whether a local branch exists.
   * @param root - repository directory.
   * @param branch - short branch name.
   * @param signal - caller cancellation.
   * @returns true when `refs/heads/<branch>` exists.
   */
  async hasBranch(root: string, branch: string, signal: AbortSignal): Promise<boolean> {
    const outcome = await this.run(root, ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], signal, { allowed: [0, 1] })
    return outcome.exitCode === 0
  }

  /**
   * Create a new branch at `commit` checked out at `path`. Fails when the
   * branch or path exists; never overwrites either.
   * @param root - repository directory.
   * @param path - absolute checkout directory that must not exist.
   * @param branch - new branch name.
   * @param commit - start commit.
   * @param signal - caller cancellation.
   */
  async addWorktree(root: string, path: string, branch: string, commit: string, signal: AbortSignal): Promise<void> {
    await this.run(root, ['worktree', 'add', '--no-track', '-b', branch, path, commit], signal)
  }

  /**
   * Record the complete state of a checkout, untracked non-ignored files
   * included, as a tree object without touching the checkout's own index.
   * @param worktree - checkout directory.
   * @param signal - caller cancellation.
   * @returns the tree id.
   */
  async snapshot(worktree: string, signal: AbortSignal): Promise<string> {
    const scratch = await mkdtemp(join(tmpdir(), 'wish-mission-index-'))
    try {
      const env = { GIT_INDEX_FILE: join(scratch, 'index') }
      await this.run(worktree, ['read-tree', 'HEAD'], signal, { env })
      await this.run(worktree, ['add', '--all', '--', '.'], signal, { env })
      return (await this.run(worktree, ['write-tree'], signal, { env })).stdout.trim()
    } finally {
      await rm(scratch, { recursive: true, force: true })
    }
  }

  /**
   * Paths that differ between two tree-ish objects, with line counts.
   * @param cwd - repository directory.
   * @param from - base tree-ish.
   * @param to - candidate tree-ish.
   * @param signal - caller cancellation.
   * @returns the changed files in path order.
   */
  async changedFiles(cwd: string, from: string, to: string, signal: AbortSignal): Promise<ChangedFile[]> {
    const [status, numstat] = await Promise.all([
      this.run(cwd, ['diff-tree', '-r', '-z', '--no-renames', '--name-status', from, to], signal),
      this.run(cwd, ['diff-tree', '-r', '-z', '--no-renames', '--numstat', from, to], signal),
    ])
    const counts = new Map<string, { additions: number; deletions: number }>()
    for (const record of numstat.stdout.split('\0')) {
      const match = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(record)
      if (match === null) continue
      counts.set(match[3] as string, {
        additions: match[1] === '-' ? 0 : Number(match[1]),
        deletions: match[2] === '-' ? 0 : Number(match[2]),
      })
    }
    const fields = status.stdout.split('\0').filter(field => field.length > 0)
    const files: ChangedFile[] = []
    for (let index = 0; index + 1 < fields.length; index += 2) {
      const code = fields[index] as string
      const path = fields[index + 1] as string
      let kind: ChangedFile['status'] = 'modified'
      if (code === 'A') kind = 'added'
      else if (code === 'D') kind = 'deleted'
      files.push({ path, status: kind, ...counts.get(path) ?? { additions: 0, deletions: 0 } })
    }
    return files.sort((left, right) => left.path.localeCompare(right.path))
  }

  /**
   * One file's text at a tree-ish, or `null` when the path is absent.
   * @param cwd - repository directory.
   * @param treeish - commit or tree id.
   * @param path - repository-relative path.
   * @param signal - caller cancellation.
   * @returns the file text and whether it was cut at the output bound.
   */
  async fileAt(cwd: string, treeish: string, path: string, signal: AbortSignal): Promise<{ text: string; truncated: boolean } | null> {
    const outcome = await runProcess(this.ctx, [this.limits.gitCommand, 'cat-file', 'blob', `${treeish}:${path}`], cwd, {
      timeoutMs: this.limits.gitTimeoutMs,
      maxBytes: this.limits.maxOutputBytes,
      graceMs: this.limits.graceMs,
    }, signal)
    if (outcome.timedOut) throw new MissionError('git cat-file exceeded its deadline', 'MISSION_TIMEOUT')
    if (outcome.exitCode !== 0) return null
    return { text: outcome.stdout, truncated: outcome.truncated }
  }

  /**
   * Commit every change in a checkout to its current branch, skipping hooks
   * and signing so the snapshot is reproducible. Does nothing when clean.
   * @param worktree - checkout directory.
   * @param message - commit message.
   * @param signal - caller cancellation.
   * @returns the new HEAD commit.
   */
  async commitAll(worktree: string, message: string, signal: AbortSignal): Promise<string> {
    await this.run(worktree, ['add', '--all', '--', '.'], signal)
    const staged = await this.run(worktree, ['diff', '--cached', '--quiet'], signal, { allowed: [0, 1] })
    if (staged.exitCode === 1) {
      await this.run(worktree, [
        '-c', 'user.name=Wish mission', '-c', 'user.email=wish-mission@localhost', '-c', 'commit.gpgsign=false',
        'commit', '--no-verify', '-m', message,
      ], signal)
    }
    return (await this.run(worktree, ['rev-parse', 'HEAD'], signal)).stdout.trim()
  }

  /**
   * Remove a clean registered worktree without force; the branch remains.
   * @param root - repository directory.
   * @param path - checkout directory.
   * @param signal - caller cancellation.
   */
  async removeWorktree(root: string, path: string, signal: AbortSignal): Promise<void> {
    await this.run(root, ['worktree', 'remove', path], signal)
  }

  /**
   * The Git version line.
   * @param cwd - any directory.
   * @param signal - caller cancellation.
   * @returns text such as `git version 2.47.0`.
   */
  async version(cwd: string, signal: AbortSignal): Promise<string> {
    return (await this.run(cwd, ['--version'], signal)).stdout.trim()
  }
}
