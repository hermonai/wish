import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, expect, it } from 'vitest'
import { runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'

const root = fileURLToPath(new URL('../../../../../../', import.meta.url))
const config = fileURLToPath(new URL('./fixtures/wish-review.patch.yml', import.meta.url))
const check = "const assert = require('node:assert/strict')\nassert.equal(require('./sum.cjs')(2,3), 5)\nconsole.log('SUM_OK')\n"

it('repairs a failing addition check and reviews its diff through the headless profile', async () => {
  const { stdout } = await runLoaderSmoke({
    label: 'Wish review coding journey',
    tempDirPrefix: 'wish-review-journey-',
    binScript: join(root, 'apps/cli/src/bin.ts'),
    sourceImport: 'tsx/esm',
    configPath: config,
    tsconfigPath: join(root, 'tsconfig.json'),
    binArgs: ['headless', '--patch', config, '--json', '--permission-mode', 'workspace-write',
      '/wish-review Repair sum.cjs, keep check.cjs unchanged, verify addition and review the result.'],
    env: { DEEPSEEK_API_KEY: '', WISH_TELEMETRY_DISABLED: '1' },
    async prepare(cwd) {
      execFileSync('git', ['init', '-q'], { cwd })
      await writeFile(join(cwd, 'sum.cjs'), 'module.exports = (a, b) => a - b\n')
      await writeFile(join(cwd, 'check.cjs'), check)
      execFileSync('git', ['add', '--', 'sum.cjs', 'check.cjs'], { cwd })
      const skills = join(cwd, '.agents/skills')
      await mkdir(skills, { recursive: true })
      await cp(join(root, 'packages/preset/agent-preset/skills/wish-review'), join(skills, 'wish-review'), { recursive: true })
    },
    async inspect(cwd) {
      expect(await readFile(join(cwd, 'check.cjs'), 'utf8')).toBe(check)
      expect(execFileSync(process.execPath, ['check.cjs'], { cwd, encoding: 'utf8' }).trim()).toBe('SUM_OK')
      expect(execFileSync('git', ['diff', '--name-only'], { cwd, encoding: 'utf8' }).trim()).toBe('sum.cjs')
    },
  })
  const events = stdout.trim().split('\n').map(line => JSON.parse(line) as Record<string, unknown>)
  const results = events.filter(event => event.type === 'tool_result')
  expect(results).toHaveLength(5)
  expect(results[1]!.result).toContain('AssertionError')
  expect(results[3]!.result).toContain('SUM_OK')
  const report = results[4]!.result
  assert(typeof report === 'string')
  expect(report, report).toMatch(/^\{/u)
  expect(JSON.parse(report)).toMatchObject({ unstaged: { files: 1, added: 1, deleted: 1, findingCount: 0 } })
}, 60_000)
