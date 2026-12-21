import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { beforeMessage, startRelay } from './warm.mjs'

const chat = { model: 'm', stream: true, tools: [{ type: 'function' }], messages: [{ role: 'system', content: 'rules' }, { role: 'user', content: 'private words' }] }

async function setup(t) {
  const home = await mkdtemp(join(tmpdir(), 'warm-'))
  const seen = []
  const server = createServer((q, r) => {
    let text = ''
    q.on('data', (d) => { text += d }).on('end', () => {
      const body = JSON.parse(text)
      seen.push([q.url, body])
      if (q.url === '/api/chat') return r.end(JSON.stringify({ _debug_info: { rendered_template: `<|s|>rules <b><|u|>\n${body.messages.at(-1).content}<|a|>` } }))
      if (q.url === '/api/generate') return r.end('{}')
      r.writeHead(200, { 'content-type': 'text/event-stream' })
      if (text.includes('forever')) { r.on('close', () => seen.push(['stopped'])); r.write('data: 1\n\n') } else r.end('data: [DONE]\n\n')
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const ollama = `http://127.0.0.1:${server.address().port}`
  t.after(async () => { server.closeAllConnections(); server.close(); await rm(home, { recursive: true, force: true }) })
  const open = () => startRelay({ ollama, token: 'secret', home, model: 'm' })
  const send = (relay, body, headers = {}) => fetch(relay.url + '/chat/completions', { method: 'POST', body: JSON.stringify(body), headers: { authorization: 'Bearer secret', ...headers } })
  return { home, seen, open, send }
}

test('passes a chat through and remembers the instructions, never a message', async (t) => {
  const { home, seen, open, send } = await setup(t)
  const relay = await open()
  assert.equal(await relay.warm(), false)
  assert.deepEqual(seen.pop(), ['/api/generate', { model: 'm', stream: false, keep_alive: '30m' }])
  const reply = await send(relay, chat)
  assert.equal(await reply.text(), 'data: [DONE]\n\n')
  assert.deepEqual(seen.pop(), ['/v1/chat/completions', chat])
  await sleep(100)
  const file = join(home, 'local-prompt.json')
  assert.doesNotMatch(await readFile(file, 'utf8'), /private words/)
  assert.equal((await stat(file)).mode & 0o777, 0o600)
  relay.close()
  const next = await open()
  assert.equal(await next.warm(), true)
  const [path, warmed] = seen.pop()
  assert.deepEqual([path, warmed.raw, warmed.prompt, warmed.options], ['/api/generate', true, '<|s|>rules <b>', { num_predict: 1 }])
  assert.deepEqual(seen.at(-1)[1].tools, chat.tools)
  next.close()
})

test('refuses other callers and stops the model when Wish stops', async (t) => {
  const { seen, open, send } = await setup(t)
  const relay = await open()
  assert.equal((await send(relay, chat, { authorization: 'Bearer guess' })).status, 403)
  assert.equal((await send(relay, chat, { origin: 'http://example.com' })).status, 403)
  assert.equal((await fetch(relay.url + '/models', { headers: { authorization: 'Bearer secret' } })).status, 404)
  assert.equal(seen.length, 0)
  const stop = new AbortController()
  const reply = await fetch(relay.url + '/chat/completions', { method: 'POST', signal: stop.signal, headers: { authorization: 'Bearer secret' }, body: JSON.stringify({ ...chat, note: 'forever' }) })
  assert.equal(reply.status, 200)
  stop.abort()
  await sleep(100)
  assert.deepEqual(seen.at(-1), ['stopped'])
  relay.close()
})

test('prepares nothing when the prompt cannot be read back', () => {
  assert.equal(beforeMessage(undefined, 'x'), undefined)
  assert.equal(beforeMessage('A', 'B'), undefined)
})
