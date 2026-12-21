/** Prepare the environment for the standard Wish profile launcher. */
import { constants } from 'node:fs'
import { access, realpath, stat } from 'node:fs/promises'
import { homedir, totalmem } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { candidates, supportsWorkspace } from './model.mjs'

async function ollama(route, model) {
  const result = await fetch('http://127.0.0.1:11434/api/' + route, {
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
// Ollama ignores the OpenAI client’s required authorization placeholder.
process.env.WISH_OLLAMA_LOCAL = 'ollama'
console.error('Wish local · ' + selected)

const reviewer = process.env.WISH_GLIDE_REVIEW || fileURLToPath(new URL('../../../glide/clients/target/release/glide-review', import.meta.url))
if (!isAbsolute(reviewer)) throw new Error('WISH_GLIDE_REVIEW must be an absolute path.')
process.env.WISH_GLIDE_BRIDGE = fileURLToPath(new URL('./glide-review.mjs', import.meta.url))
try {
  await access(reviewer, constants.X_OK)
  if (!(await stat(reviewer)).isFile()) throw new Error('Expected a regular Glide reviewer executable.')
  process.env.WISH_GLIDE_REVIEW = await realpath(reviewer)
  console.error('Glide preview enabled')
} catch (error) {
  if (process.env.WISH_GLIDE_REVIEW || error.code !== 'ENOENT') throw error
  process.env.WISH_GLIDE_REVIEW = ''
  console.error('Glide preview unavailable. Run pnpm wish:install on macOS. Continuing without review.')
}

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
  console.error('MapleAI agents unavailable. Start platform/uaip/stack.py to connect them.')
}
