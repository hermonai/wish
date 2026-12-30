/** Replay a local model's rehearsal through the shipped headless MCP overlay. */
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, expect, it } from 'vitest'
import { runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'

const root = fileURLToPath(new URL('../../../../../../', import.meta.url))
const config = fileURLToPath(new URL('./fixtures/glide-local.patch.yml', import.meta.url))

it('records a read-only Glide preview from the local headless profile', async () => {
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
    env: {
      WISH_GLIDE_BRIDGE: join(root, 'scripts/wish-local/glide-bridge.mjs'),
      WISH_GLIDE_REVIEW: process.env.WISH_TEST_GLIDE_REVIEW || join(root, 'apps/cli/tests/profiles/headless/tests/fixtures/glide-review.sh'),
      WISH_GLIDE_SOCKET: join(root, 'no-glide-here/control.sock'),
      WISH_OLLAMA_MODEL: 'fixture', WISH_TELEMETRY_DISABLED: '1',
    },
  })
  const events = stdout.trim().split('\n').map(line => JSON.parse(line) as Record<string, unknown>)
  const results = events.filter(event => event.type === 'tool_result')
  expect(events.filter(event => event.type === 'tool_call').map(event => event.tool)).toEqual(['mcp__glide__review'])
  expect(results).toHaveLength(1)
  expect(results[0]!.status, JSON.stringify(results[0])).toBe('completed')
  const result = results[0]!.result
  assert(typeof result === 'string')
  expect(JSON.parse(result)).toMatchObject({
    preview_only: true, authorized: false, mode: 'dry-run', steps: [{ verb: 'open' }],
  })
}, 60_000)
