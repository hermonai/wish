import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it, type TestContext } from 'vitest'

const script = fileURLToPath(new URL('../skills/wish-review/review.mjs', import.meta.url))

function fixture(test: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), 'wish-review-'))
  test.onTestFinished(() => { rmSync(cwd, { recursive: true, force: true }) })
  const write = (file: string, text: string) => { writeFileSync(join(cwd, file), text) }
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' })
  const run = () => spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' })
  return { cwd, write, git, run }
}

it('separates index, working-tree and untracked evidence without echoing source or updating the index', (test) => {
  const { cwd, write, git, run } = fixture(test)
  git('init', '-q')
  write('a file.ts', 'const token = "syntheticfixture"\n')
  git('add', '--', 'a file.ts')
  write('a file.ts', 'const token = "syntheticfixture"\nconsole.log(0) // FIXME\n')
  write('new.js', 'debugger')
  const index = readFileSync(join(cwd, '.git/index'))
  const result = run()
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).not.toContain('syntheticfixture')
  expect(JSON.parse(result.stdout)).toEqual({
    staged: { files: 1, added: 1, deleted: 0, findingCount: 1, findings: [{ path: 'a file.ts', line: 1, kind: 'possibleCredential' }] },
    unstaged: { files: 1, added: 1, deleted: 0, findingCount: 2, findings: [
      { path: 'a file.ts', line: 2, kind: 'debugCode' }, { path: 'a file.ts', line: 2, kind: 'incompleteMarker' },
    ] },
    untracked: { count: 1, paths: ['new.js'] },
  })
  expect(readFileSync(join(cwd, '.git/index'))).toEqual(index)
  expect(run().stdout).toBe(result.stdout)
})

it('caps examples while retaining totals and reports clean evidence after a repair', (test) => {
  const { write, git, run } = fixture(test)
  git('init', '-q')
  write('add.mjs', 'export const add = (a, b) => a - b\n')
  git('add', '--', 'add.mjs')
  write('add.mjs', 'console.debug(0)\n'.repeat(35))
  const { unstaged: before } = JSON.parse(run().stdout) as { unstaged: Record<string, unknown> }
  expect(before.findingCount).toBe(35)
  expect(before.findings).toHaveLength(30)
  write('add.mjs', 'export const add = (a, b) => a + b\n')
  const { unstaged } = JSON.parse(run().stdout) as Record<string, unknown>
  expect(unstaged).toEqual({ files: 1, added: 1, deleted: 1, findings: [], findingCount: 0 })
})

it('reports unavailable Git evidence separately from empty findings', (test) => {
  const { run } = fixture(test)
  const result = run()
  expect(result.status).toBe(1)
  expect(result.stdout).toBe('')
  const { error } = JSON.parse(result.stderr) as Record<string, unknown>
  expect(error).toMatch(/^index: git exit /)
})
