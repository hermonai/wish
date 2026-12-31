// Stdio MCP adapter to Glide: the native plan reviewer, and the Glide app through its private control socket.
// Glide owns the mode, screen sharing and every pause. This adapter cannot choose a mode, send raw input or read the
// screen, and it never starts a backend of its own.
import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'

const [reviewer = '', socketPath = join(homedir(), '.glide', 'control-8765.sock')] = process.argv.slice(2)
const REPLY_MS = 15_000
const REPLY_BYTES = 262_144
const NOT_CONNECTED = 'Glide is not connected, so nothing was sent. Ask the person to open Glide, turn it on and choose a mode, then try again.'
const REFUSED = 'Glide did not accept this connection, so nothing was done. Ask the person to quit and reopen Glide, then try again.'
const UNKNOWN = 'Glide did not answer, so the outcome is unknown. Do not send the request again. Read task_status, or ask the person to check Glide.'

/** An expected failure whose message is written for the person. */
class GlideError extends Error {}

const schema = (properties = {}) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const acting = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
const taskId = { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER }

const tools = [
  ...reviewer ? [{
    name: 'review',
    description: 'Preview Glide commands on macOS without acting. Example lines: [\'open "Google Chrome"\'].',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: schema({ lines: { type: 'array', minItems: 1, maxItems: 32, items: { type: 'string', maxLength: 1024 } } }),
    call: review,
  }] : [],
  {
    name: 'request_task',
    description: 'Ask the Glide app to do one desktop task, in plain words. It runs in the mode the person chose in Glide: '
      + 'Dry-run only shows the plan. Glide pauses before risky steps. Returns a task_id for task_status. '
      + 'Never send the same task twice.',
    annotations: acting,
    inputSchema: schema({ text: { type: 'string', minLength: 1, maxLength: 2000 } }),
    call: async ({ text }) => report(await control({ op: 'run_task', text })),
  },
  {
    name: 'task_status',
    description: 'Read one Glide task by its task_id. An outcome of null means it is still running; needs_input means Glide asked the person something.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: schema({ task_id: taskId }),
    call: async args => report(await control({ op: 'task_status', id: args.task_id })),
  },
  {
    name: 'stop',
    description: 'Stop the current Glide task and its pending steps. It cannot undo steps already done.',
    annotations: { ...acting, destructiveHint: false, idempotentHint: true },
    inputSchema: schema(),
    call: async () => ({ stopped: (await control({ op: 'stop' })).stopped === true }),
  },
]

function review({ lines }) {
  if (lines.some(line => /[\r\n]/.test(line))) throw new GlideError('Each command must be one line.')
  const input = JSON.stringify({ platform: 'macos', mode: 'dry-run', width: 1600, height: 900, lines })
  let result
  try {
    result = JSON.parse(execFileSync(reviewer, [], { input, encoding: 'utf8', timeout: 5000, maxBuffer: REPLY_BYTES, env: {}, stdio: 'pipe' }))
  } catch (cause) {
    throw new GlideError('Glide could not preview these command lines.', { cause })
  }
  if (result?.authorized !== false || result.preview_only !== true) throw new GlideError('Glide could not preview these command lines.')
  return result
}

/** Keep only what a caller needs to follow the task. A dry run also completes, so say plainly that nothing happened. */
function report(task) {
  const notes = Array.isArray(task?.notes) ? task.notes.filter(note => typeof note === 'string').slice(-20).map(note => note.slice(0, 500)) : []
  const mode = typeof task?.mode === 'string' ? task.mode : 'unknown'
  return {
    task_id: task?.task_id, state: task?.state, outcome: task?.outcome ?? null, mode, notes,
    ...mode === 'dry-run' ? { did: 'Nothing on the screen. Glide is in dry-run and only planned the steps.' } : {},
  }
}

/** The socket must sit in a folder that only this person can open; otherwise another account could answer for Glide. */
function trusted() {
  try {
    const folder = lstatSync(dirname(socketPath))
    const socket = lstatSync(socketPath)
    return folder.isDirectory() && folder.uid === process.getuid() && (folder.mode & 0o077) === 0
      && socket.isSocket() && socket.uid === process.getuid()
  } catch (_missing) {
    return false
  }
}

/**
 * Glide 0.6 answers only a request that carries the token it writes beside its socket at every start, so it is read
 * again each time. An older Glide writes no token and expects none.
 */
function credential() {
  const path = socketPath.replace(/\.sock$/, '') + '.token'
  try {
    const file = lstatSync(path)
    if (!file.isFile() || file.uid !== process.getuid() || (file.mode & 0o077) !== 0) return {}
    const token = readFileSync(path, 'utf8').trim()
    return /^[0-9A-Za-z]{32,256}$/.test(token) ? { token } : {}
  } catch (_missing) {
    return {}
  }
}

/** Send one request. A request that left without an answer is never repeated. */
function control(request) {
  if (!trusted()) throw new GlideError(NOT_CONNECTED)
  const body = JSON.stringify({ ...request, ...credential() }) + '\n'
  return new Promise((resolve, reject) => {
    let sent = false
    let text = ''
    const socket = connect(socketPath)
    const finish = (error, value) => {
      clearTimeout(timer)
      socket.destroy()
      if (error) reject(error)
      else resolve(value)
    }
    const lost = () => { finish(new GlideError(sent ? UNKNOWN : NOT_CONNECTED)) }
    const timer = setTimeout(lost, REPLY_MS)
    socket.setEncoding('utf8')
    socket.once('connect', () => {
      sent = true
      socket.write(body)
    })
    socket.on('data', (chunk) => {
      text += chunk
      if (text.length > REPLY_BYTES) return lost()
      if (!text.includes('\n')) return
      let reply
      try { reply = JSON.parse(text) } catch (_malformed) { return lost() }
      if (reply?.offline === true) return finish(new GlideError(NOT_CONNECTED))
      if (reply?.error === 'unauthorized') return finish(new GlideError(REFUSED))
      if (typeof reply?.error === 'string') return finish(new GlideError('Glide refused: ' + reply.error.slice(0, 500)))
      if (reply?.value === null || typeof reply?.value !== 'object') return lost()
      finish(undefined, reply.value)
    })
    socket.once('error', lost)
    socket.once('close', lost)
  })
}

/** Accept exactly the declared arguments. */
function accepts({ properties, required }, args) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return false
  if (Object.keys(args).length !== required.length || !required.every(name => Object.hasOwn(args, name))) return false
  return required.every((name) => {
    const rule = properties[name]
    const value = args[name]
    if (rule.type === 'integer') return Number.isSafeInteger(value) && value >= rule.minimum
    if (rule.type === 'string') return value.trim?.() && value.length <= rule.maxLength
    return Array.isArray(value) && value.length >= rule.minItems && value.length <= rule.maxItems
      && value.every(item => typeof item === 'string' && item.length <= rule.items.maxLength)
  })
}

async function respond(method, params) {
  if (method === 'initialize') return {
    protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'glide', version: '2.0.0' },
  }
  if (method === 'ping') return {}
  if (method === 'tools/list') return { tools: tools.map(({ call: _call, ...tool }) => tool) }
  const tool = method === 'tools/call' ? tools.find(({ name }) => name === params?.name) : undefined
  if (tool === undefined) return undefined
  const args = params.arguments ?? {}
  const failed = text => ({ isError: true, content: [{ type: 'text', text }] })
  if (!accepts(tool.inputSchema, args)) return failed('Glide accepts only the documented arguments for ' + tool.name + '.')
  try {
    return { content: [{ type: 'text', text: JSON.stringify(await tool.call(args)) }] }
  } catch (error) {
    if (!(error instanceof GlideError)) throw error
    return failed(error.message)
  }
}

for await (const line of createInterface({ input: process.stdin })) {
  let id = null
  try {
    const request = JSON.parse(line)
    if (request.id === undefined) continue
    id = request.id
    const result = await respond(request.method, request.params)
    const reply = result ? { result } : { error: { code: -32601, message: 'Unknown method' } }
    console.log(JSON.stringify({ jsonrpc: '2.0', id, ...reply }))
  } catch (_invalid) {
    console.log(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid request' } }))
  }
}
