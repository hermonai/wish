/** Prepare the environment for the standard Wish profile launcher. */
import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { access, mkdir, realpath, stat } from 'node:fs/promises'
import { homedir, totalmem } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { candidates, supportsWorkspace } from './model.mjs'
import { startRelay } from './warm.mjs'

const OLLAMA = 'http://127.0.0.1:11434'

async function ollama(route, model) {
  const result = await fetch(OLLAMA + '/api/' + route, {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    method: model ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: model ? JSON.stringify({ model }) : undefined,
  }).catch(error => { throw new Error('Start local Ollama on port 11434 and retry.', { cause: error }) })
  if (!result.ok) throw new Error('Ollama could not describe local models. Check ollama list.')
  return result.json()
}

const names = candidates(await ollama('tags'), process.env.WISH_OLLAMA_MODEL, totalmem())
let selected
for (const name of names) {
  if (supportsWorkspace(await ollama('show', name))) {
    selected = name
    break
  }
}
if (!selected) throw new Error('No eligible installed vision and tools model. Check ollama list and WISH_OLLAMA_MODEL.')
process.env.WISH_HOME = process.env.WISH_LOCAL_HOME || join(homedir(), '.wish-local')
process.env.WISH_OLLAMA_MODEL = selected
console.error('Wish local · ' + selected)
await mkdir(process.env.WISH_HOME, { recursive: true, mode: 0o700 })
// The relay keeps the model loaded and its instructions read, so a first reply does not wait for both. Workers and
// child processes load this file too and share the relay of the process that started them.
if (!process.env.WISH_OLLAMA_URL) {
  process.env.WISH_OLLAMA_LOCAL = randomBytes(24).toString('hex')
  const relay = await startRelay({ ollama: OLLAMA, token: process.env.WISH_OLLAMA_LOCAL, home: process.env.WISH_HOME, model: selected })
  process.env.WISH_OLLAMA_URL = relay.url
  void relay.warm().then(
    (ready) => { if (ready) console.error('The model has read its instructions and is ready.') },
    () => { console.error('Could not prepare the model. The first reply may take longer.') },
  )
}

// Glide's plan preview is a separate native program. The Glide app itself is reached through its own private socket.
const reviewer = process.env.WISH_GLIDE_REVIEW || fileURLToPath(new URL('../../../glide/clients/target/release/glide-review', import.meta.url))
if (!isAbsolute(reviewer)) throw new Error('WISH_GLIDE_REVIEW must be an absolute path.')
process.env.WISH_GLIDE_BRIDGE = fileURLToPath(new URL('./glide-bridge.mjs', import.meta.url))
try {
  await access(reviewer, constants.X_OK)
  if (!(await stat(reviewer)).isFile()) throw new Error('Expected a regular Glide reviewer executable.')
  process.env.WISH_GLIDE_REVIEW = await realpath(reviewer)
} catch (error) {
  if (process.env.WISH_GLIDE_REVIEW || error.code !== 'ENOENT') throw error
  process.env.WISH_GLIDE_REVIEW = ''
}
const glidePort = process.env.GLIDE_PORT || '8765'
if (!/^\d{1,5}$/.test(glidePort)) throw new Error('GLIDE_PORT must be a port number.')
process.env.WISH_GLIDE_SOCKET = join(homedir(), '.glide', 'control-' + glidePort + '.sock')
const installed = await Promise.all([join(homedir(), 'Applications/Glide.app'), '/Applications/Glide.app']
  .map(path => access(path).then(() => true, () => false)))
process.env.WISH_GLIDE = process.env.WISH_GLIDE_REVIEW || installed.some(Boolean) ? '1' : ''
console.error(process.env.WISH_GLIDE
  ? 'Glide tools ready. Open Glide and choose a mode before asking for a desktop task.'
  : 'Glide is not installed. Run pnpm wish:install on macOS to add it.')

// The Agents page and its chat tools stay off until a local MapleAI stack has written their profiles.
const sibling = path => fileURLToPath(new URL('../../../' + path, import.meta.url))
const present = path => access(path, constants.R_OK).then(() => true, () => false)
const seats = join(homedir(), '.maple', 'nexus', 'seats')
const uaip = process.env.WISH_UAIP_PROFILE || join(seats, 'wish.json')
if (!isAbsolute(uaip)) throw new Error('WISH_UAIP_PROFILE must be an absolute path.')
if (await present(uaip)) {
  process.env.WISH_UAIP_PROFILE = uaip
  process.env.WISH_UAIP_MCP_PROFILE ||= join(dirname(uaip), 'mcp.json')
  process.env.WISH_UAIP_PYTHON ||= sibling('standing-evidence/venv/bin/python')
  const tools = sibling('platform/uaip/mcp.py')
  const ready = await Promise.all([tools, process.env.WISH_UAIP_MCP_PROFILE, process.env.WISH_UAIP_PYTHON].map(present))
  process.env.WISH_UAIP_MCP = ready.every(Boolean) ? tools : ''
  console.error('MapleAI agents enabled')
} else {
  if (process.env.WISH_UAIP_PROFILE) throw new Error('WISH_UAIP_PROFILE does not name a readable file.')
  process.env.WISH_UAIP_PROFILE = ''
  process.env.WISH_UAIP_MCP = ''
  console.error('MapleAI agents are off. Start the local MapleAI stack, then start Wish again.')
}
