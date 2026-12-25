/** Boot the regular Cordis web stack without granting the assistant a workspace. */
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assistantModels } from './assistant-models.mjs'

const supplied = process.argv.slice(2)
const args = supplied.filter(arg => arg !== '--voice')
if (args.some(arg => arg !== '--no-open' && arg !== '--list')) {
  throw new Error('Use wish:assistant [--voice] [--no-open] or wish:assistant --list. Network and patch overrides are unavailable.')
}
const catalog = await assistantModels({
  hermonModel: process.env.WISH_HERMON_MODEL,
  hermonPort: process.env.WISH_HERMON_PORT,
  listOnly: args.includes('--list'),
  ollamaModel: process.env.WISH_OLLAMA_MODEL,
})
if (args.includes('--list')) {
  const { displayName, models } = catalog.providers[catalog.provider]
  console.log(JSON.stringify({ source: displayName, selected: catalog.model, models }, null, 2))
} else {
  // The home contains sessions, plugin settings and credentials. Keep existing
  // Code profiles and their saved default provider out of this launch.
  process.env.WISH_HOME = resolve(process.env.WISH_ASSISTANT_HOME || join(homedir(), '.wish-assistant'))
  process.env.WISH_ASSISTANT_LOCAL = 'local'
  process.env.WISH_ASSISTANT_PROVIDER = catalog.provider
  process.env.WISH_ASSISTANT_MODEL = catalog.model
  process.env.WISH_ASSISTANT_ROUTES = JSON.stringify(catalog.providers)
  process.env.WISH_PERMISSION_MODE = 'read-only'
  process.env.WISH_TELEMETRY_DISABLED = '1'
  const patch = fileURLToPath(new URL('../../apps/cli/config/examples/assistant.yml', import.meta.url))
  const overlays = ['--patch', patch]
  if (supplied.includes('--voice')) {
    try {
      const { checkVoice, provider } = await import('./recognizer.mjs')
      await checkVoice()
      overlays.push('--patch', fileURLToPath(new URL('./voice.yml', import.meta.url)))
      console.error(provider.info.name + ' · local dictation enabled')
    } catch {
      console.error('Local dictation unavailable. Check the executable and speech model. Continuing with text.')
    }
  }
  process.argv.splice(2, supplied.length, 'web', ...overlays, '--host', '127.0.0.1', '--port', '0', ...args)
  console.error('Hermon Wish · Assistant · ' + catalog.provider + ' · ' + catalog.model)
  await import('../../apps/cli/src/wish.ts')
}
