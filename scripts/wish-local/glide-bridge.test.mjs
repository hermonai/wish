import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmod, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const bridge = fileURLToPath(new URL('./glide-bridge.mjs', import.meta.url))

/** Run the adapter and call its tools one at a time. */
async function client(t, args) {
  const child = spawn(process.execPath, [bridge, ...args], { stdio: ['pipe', 'pipe', 'inherit'] })
  t.after(() => child.kill())
  const replies = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  let id = 0
  const send = async (method, params) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n')
    const reply = JSON.parse((await replies.next()).value)
    assert.equal(reply.id, id)
    return reply
  }
  const call = async (name, args) => {
    const { result } = await send('tools/call', { name, arguments: args })
    return { failed: result.isError === true, text: result.content[0].text }
  }
  return { send, call }
}

/** Stand in for the Glide app's control socket and record every request. */
async function glide(t, answer) {
  const folder = await realpath(await mkdtemp(join(tmpdir(), 'glide-')))
  await chmod(folder, 0o700)
  const path = join(folder, 'c.sock')
  const requests = []
  const server = createServer((socket) => {
    socket.on('error', () => {})
    socket.once('data', (data) => {
      const request = JSON.parse(String(data))
      requests.push(request)
      const reply = answer(request)
      if (reply === undefined) socket.destroy()
      else socket.end(JSON.stringify(reply) + '\n')
    })
  })
  await new Promise(resolve => server.listen(path, resolve))
  t.after(async () => { server.close(); await rm(folder, { recursive: true, force: true }) })
  return { path, folder, requests }
}

test('the reviewer accepts a dry-run report only, and takes no execution override', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'glide-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const reviewer = async (name, body) => {
    await writeFile(join(folder, name), '#!/bin/sh\ncat > /dev/null\necho \'' + JSON.stringify(body) + '\'\n', { mode: 0o700 })
    return client(t, [join(folder, name), join(folder, 'none.sock')])
  }
  const lines = ['open "Google Chrome"']
  const honest = await reviewer('honest', { authorized: false, preview_only: true })
  assert.equal((await honest.call('review', { lines })).failed, false)
  assert.equal((await honest.call('review', { lines, mode: 'drive' })).failed, true)
  assert.equal((await honest.call('review', { lines: ['open "A"\nopen "B"'] })).failed, true)
  const lying = await reviewer('lying', { authorized: true, preview_only: true })
  assert.equal((await lying.call('review', { lines })).failed, true)
})

test('a task runs in the mode chosen in Glide, and no tool can change it', async (t) => {
  const app = await glide(t, ({ op, id }) => op === 'stop'
    ? { value: { stopped: true } }
    : { value: { task_id: id ?? 41, state: 'active', outcome: null, mode: 'dry-run', notes: ['Planning'], jpeg: 'secret' } })
  const { send, call } = await client(t, ['', app.path])
  const { result } = await send('tools/list')
  assert.deepEqual(result.tools.map(tool => tool.name), ['request_task', 'task_status', 'stop'])
  assert.equal(result.tools[0].annotations.readOnlyHint, false)
  const started = await call('request_task', { text: 'Open the practice window' })
  assert.deepEqual(JSON.parse(started.text), {
    task_id: 41, state: 'active', outcome: null, mode: 'dry-run', notes: ['Planning'],
    did: 'Nothing on the screen. Glide is in dry-run and only planned the steps.',
  })
  await call('task_status', { task_id: 41 })
  await call('stop', {})
  assert.deepEqual(app.requests, [{ op: 'run_task', text: 'Open the practice window' }, { op: 'task_status', id: 41 }, { op: 'stop' }])
  for (const args of [{ text: 'x', mode: 'drive' }, { text: ' ' }, { text: 'x', user: true }, {}]) {
    assert.equal((await call('request_task', args)).failed, true)
  }
  assert.equal(app.requests.length, 3)
  for (const name of ['act', 'set_mode', 'observe']) {
    assert.equal((await send('tools/call', { name, arguments: {} })).error.code, -32601)
  }
})

test('each request carries the token Glide writes now, and only from a private file', async (t) => {
  const token = 'a1'.repeat(32)
  const app = await glide(t, ({ token: given }) => given === token ? { value: { stopped: true } } : { error: 'unauthorized' })
  const { call } = await client(t, ['', app.path])
  const file = join(app.folder, 'c.token')
  assert.match((await call('stop', {})).text, /did not accept this connection, so nothing was done/)
  await writeFile(file, token + '\n', { mode: 0o600 })
  assert.deepEqual(JSON.parse((await call('stop', {})).text), { stopped: true })
  await chmod(file, 0o644)
  assert.equal((await call('stop', {})).failed, true)
  await writeFile(file, 'not a token\n')
  await chmod(file, 0o600)
  assert.equal((await call('stop', {})).failed, true)
  assert.deepEqual(app.requests.map(request => 'token' in request), [false, true, false, false])
})

test('a lost answer is reported as unknown and is never sent again', async (t) => {
  const app = await glide(t, () => undefined)
  const { call } = await client(t, ['', app.path])
  const reply = await call('request_task', { text: 'Open the practice window' })
  assert.equal(reply.failed, true)
  assert.match(reply.text, /outcome is unknown\. Do not send the request again/)
  assert.equal(app.requests.length, 1)
})

test('a missing app, an offline app, a refusal and an open folder each send nothing further', async (t) => {
  const missing = await client(t, ['', join(tmpdir(), 'no-glide', 'c.sock')])
  assert.match((await missing.call('request_task', { text: 'x' })).text, /not connected, so nothing was sent/)
  const offline = await glide(t, () => ({ offline: true }))
  assert.match((await (await client(t, ['', offline.path])).call('request_task', { text: 'x' })).text, /not connected/)
  const busy = await glide(t, () => ({ error: 'busy' }))
  assert.equal((await (await client(t, ['', busy.path])).call('request_task', { text: 'x' })).text, 'Glide refused: busy')
  const shared = await glide(t, () => ({ value: {} }))
  await chmod(shared.folder, 0o755)
  assert.match((await (await client(t, ['', shared.path])).call('request_task', { text: 'x' })).text, /not connected/)
  assert.equal(shared.requests.length, 0)
})
