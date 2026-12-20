import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('Glide rejects execution overrides and accepts a dry-run report only', () => {
  const bridge = fileURLToPath(new URL('./glide-review.mjs', import.meta.url))
  const lines = ['open "Google Chrome"']
  const input = [{ lines, mode: 'drive' }, { lines }].map((args, id) =>
    JSON.stringify({ id, method: 'tools/call', params: { name: 'review', arguments: args } }),
  ).join('\n')
  // Node without arguments cannot return a valid reviewer report.
  const replies = execFileSync(process.execPath, [bridge, process.execPath], { input, encoding: 'utf8', timeout: 10000 })
  assert.deepEqual(replies.trim().split('\n').map(line => JSON.parse(line).result.isError), [true, true])
})
