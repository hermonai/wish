/**
 * Relay between Wish and the Ollama on this Mac. A local model spends most of a first reply reading the same long
 * instructions and tool list, so the relay remembers that fixed part and has Ollama read it while Wish starts.
 * It saves no message, listens on loopback only and answers only the token it was given.
 */
import { readFile, rename, writeFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import { join } from 'node:path'

const REQUEST_BYTES = 64 * 1024 * 1024
/** Ollama unloads an idle model after five minutes by default, which loses the instructions it has read. */
const KEEP_ALIVE = '30m'

/**
 * The part of a chat request that repeats in every new session.
 * @param {unknown} body - An OpenAI-style chat request.
 * @returns {object | undefined} The request with its instructions and tools only, or undefined when it has none.
 */
export function fixedPart(body) {
  const first = body?.messages?.[0]
  if (first?.role !== 'system' || !Array.isArray(body.tools) || body.tools.length === 0) return undefined
  return { ...body, messages: [first] }
}

/**
 * The text a model reads before the first message. Some models can only continue from the exact point where they
 * stopped reading, so the text ends where the message's own marker begins.
 * @param {unknown} one - The rendered prompt with one message.
 * @param {unknown} other - The same prompt with another message.
 * @returns {string | undefined} The shared text, or undefined when the prompts share none.
 */
export function beforeMessage(one, other) {
  if (typeof one !== 'string' || typeof other !== 'string') return undefined
  let end = 0
  while (end < one.length && one[end] === other[end]) end++
  return one.slice(0, Math.max(0, one.slice(0, end).lastIndexOf('<'))) || undefined
}

/**
 * Start the relay.
 * @param {object} options - Relay options.
 * @param {string} options.ollama - Ollama origin.
 * @param {string} options.token - Bearer token that Wish sends.
 * @param {string} options.home - Private Wish home that keeps the fixed part between runs.
 * @param {string} options.model - Selected model.
 * @returns {Promise<{ url: string, warm: () => Promise<boolean>, close: () => void }>} The relay's address and controls.
 */
export async function startRelay({ ollama, token, home, model }) {
  const file = join(home, 'local-prompt.json')
  let saved = await readFile(file, 'utf8').catch(() => '')
  const remember = async (text) => {
    let part
    try { part = fixedPart(JSON.parse(text)) } catch (_notJson) { return }
    const next = part === undefined ? saved : JSON.stringify(part)
    if (next === saved) return
    saved = next
    await writeFile(file + '.new', next, { mode: 0o600 })
    await rename(file + '.new', file)
  }
  const server = createServer((incoming, outgoing) => {
    const refuse = (status) => { outgoing.writeHead(status).end() }
    if (incoming.headers.authorization !== 'Bearer ' + token || incoming.headers.origin !== undefined) return refuse(403)
    if (incoming.method !== 'POST' || incoming.url !== '/v1/chat/completions') return refuse(404)
    const chunks = []
    let size = 0
    incoming.on('data', (chunk) => {
      size += chunk.length
      if (size > REQUEST_BYTES) incoming.destroy()
      else chunks.push(chunk)
    })
    incoming.on('end', () => {
      const body = Buffer.concat(chunks)
      const upstream = request(ollama + '/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': body.length },
      }, (reply) => {
        outgoing.writeHead(reply.statusCode ?? 502, { 'content-type': reply.headers['content-type'] ?? 'application/json' })
        reply.pipe(outgoing)
        if (reply.statusCode === 200) void remember(body.toString('utf8')).catch(() => {})
      })
      upstream.on('error', () => { if (outgoing.headersSent) outgoing.destroy(); else refuse(502) })
      // Stopping a reply in Wish stops the model too.
      outgoing.on('close', () => { upstream.destroy() })
      upstream.end(body)
    })
  })
  await new Promise((resolve, reject) => { server.once('error', reject).listen(0, '127.0.0.1', resolve) })
  server.unref()
  const post = async (path, body) => {
    const reply = await fetch(ollama + path, {
      method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, stream: false, ...body }),
    })
    const value = await reply.json()
    return reply.ok ? value : undefined
  }
  const render = async (part, content) => {
    const value = await post('/api/chat', { messages: [...part.messages, { role: 'user', content }], tools: part.tools, _debug_render_only: true })
    return value?._debug_info?.rendered_template
  }
  return {
    url: `http://127.0.0.1:${server.address().port}/v1`,
    async warm() {
      if (await post('/api/generate', { keep_alive: KEEP_ALIVE }) === undefined || saved === '') return false
      const part = JSON.parse(saved)
      if (part.model !== model) return false
      const prompt = beforeMessage(await render(part, 'A'), await render(part, 'B'))
      if (prompt === undefined) return false
      return await post('/api/generate', { raw: true, prompt, options: { num_predict: 1 } }) !== undefined
    },
    close: () => { server.close() },
  }
}
