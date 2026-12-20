/** Prepare the environment for the standard Wish profile launcher. */
import { constants } from 'node:fs'
import { access, realpath, stat } from 'node:fs/promises'
import { homedir, totalmem } from 'node:os'
import { isAbsolute, join } from 'node:path'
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

const location = process.env.WISH_GLIDER || fileURLToPath(
  new URL('../../../glider/dist/Glider.app/Contents/MacOS/glider', import.meta.url),
)
if (!isAbsolute(location)) throw new Error('Set WISH_GLIDER to an absolute executable path.')
const executable = await realpath(location).catch(error => {
  throw new Error('Set WISH_GLIDER to a trusted Glider executable supporting mcp --offline.', { cause: error })
})
if (!(await stat(executable)).isFile()) throw new Error('WISH_GLIDER must name a regular file.')
await access(executable, constants.X_OK)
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
process.env.WISH_GLIDER = executable
process.env.WISH_OLLAMA_MODEL = selected
// Ollama ignores the OpenAI client’s required authorization placeholder.
process.env.WISH_OLLAMA_LOCAL = 'ollama'
console.error('Wish local · ' + selected + ' · Glider offline')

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
}
