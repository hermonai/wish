/** Replay a local model's rehearsal through the shipped headless MCP overlay. */
import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, expect, it } from 'vitest'
import { runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'

const root = fileURLToPath(new URL('../../../../../../', import.meta.url))
const config = fileURLToPath(new URL('./fixtures/glider-local.patch.yml', import.meta.url))

it('records a read-only Glider plan from the local headless profile', async () => {
  const { stdout } = await runLoaderSmoke({
    label: 'Wish local rehearsal',
    tempDirPrefix: 'wish-local-',
    binScript: join(root, 'apps/cli/src/bin.ts'),
    sourceImport: 'tsx/esm',
    configPath: config,
    tsconfigPath: join(root, 'tsconfig.json'),
    binArgs: ['headless', '--patch', join(root, 'scripts/wish-local/ollama.yml'),
      '--patch', join(root, 'scripts/wish-local/headless.yml'), '--patch', config,
      '--json', '--permission-mode', 'read-only', 'Rehearse Open Chrome'],
    env: { WISH_GLIDER: process.execPath, WISH_OLLAMA_MODEL: 'fixture', WISH_TELEMETRY_DISABLED: '1' },
    async prepare(cwd) {
      await copyFile(new URL('./fixtures/glider-stdio.cjs', import.meta.url), join(cwd, 'mcp'))
    },
  })
  const events = stdout.trim().split('\n').map(line => JSON.parse(line) as Record<string, unknown>)
  const results = events.filter(event => event.type === 'tool_result')
  expect(events.filter(event => event.type === 'tool_call').map(event => event.tool)).toEqual(['mcp__glider__rehearse'])
  expect(results).toHaveLength(1)
  expect(results[0]!.status).toBe('completed')
  const result = results[0]!.result
  assert(typeof result === 'string')
  expect(JSON.parse(result)).toMatchInlineSnapshot(`
    {
      "acted": false,
      "authorized": false,
      "request": {
        "goal": "Open Chrome",
      },
      "route": "flight",
    }
  `)
}, 60_000)
