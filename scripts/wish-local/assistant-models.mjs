/** Local text generation for the Assistant preset. Discovery never installs or mutates a model. */
import { totalmem } from 'node:os'
import { candidates } from './model.mjs'

const ollama = 'http://127.0.0.1:11434'
const hermon = 'http://127.0.0.1:11435'

async function query(url, body) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new Error(`Local model service returned HTTP ${response.status}.`)
  return response.json()
}

function route(provider, displayName, origin, models) {
  return {
    provider,
    model: models[0].id,
    providers: {
      [provider]: {
        displayName, apiKeyEnv: 'WISH_ASSISTANT_LOCAL', api: 'openai-completions',
        baseURL: origin + '/v1', models,
      },
    },
  }
}

/**
 * Select only one local backend per launch. A Hermon request must pass the
 * native preheat operation, since its /api/tags list can include proxied models.
 * @param {{ hermonModel?: string, ollamaModel?: string }} selection Exact local name, or automatic Ollama discovery.
 * @param {typeof query} request Local JSON transport.
 * @returns The selected provider, catalog and default model for the Web overlay.
 */
export async function assistantModels({ hermonModel, ollamaModel }, request = query) {
  if (hermonModel !== undefined) {
    if (ollamaModel !== undefined) throw new Error('Choose only one local model source.')
    // Only local aliases are accepted. Never feed paths, provider prefixes or URLs to the router.
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(hermonModel)
      || /cloud/i.test(hermonModel) || /^(claude-|gpt-|o[0-9]|gemini-|grok-)/i.test(hermonModel)) {
      throw new Error('Use a local Hermon model alias without a path or provider prefix.')
    }
    const result = await request(hermon + '/v1/internal/preheat', {
      model: hermonModel, items: [{ messages: [{ role: 'user', content: 'Hello' }] }],
    }).catch(cause => {
      throw new Error('Hermon native preheat failed. Check the local server, model alias and architecture support.', { cause })
    })
    if (result?.model !== hermonModel || result.primed !== 1 || result.failed !== 0) {
      throw new Error('Hermon could not preheat the requested local model.')
    }
    // The native reference build runs a 512-token context. Avoid claiming
    // the full training window or vision support on this text-only route.
    return route('hermon-local', 'Hermon Local', hermon,
      [{ id: hermonModel, contextWindow: 512, maxTokens: 128, input: ['text'], compat: { maxTokensField: 'max_tokens' } }])
  }
  if (ollamaModel === '') throw new Error('An empty Ollama model pin cannot select a model.')
  const tags = await request(ollama + '/api/tags')
  const names = candidates(tags, ollamaModel, totalmem())
  const models = []
  for (const name of new Set(names)) {
    const info = await request(ollama + '/api/show', { model: name })
    if (info?.remote_host || info?.remote_model || !Array.isArray(info?.capabilities)
      || !info.capabilities.includes('completion')) continue
    const meta = info.model_info
    const capacity = meta?.[meta?.['general.architecture'] + '.context_length']
    if (capacity !== undefined && (!Number.isSafeInteger(capacity) || capacity < 256)) continue
    const contextWindow = Math.min(capacity ?? 4096, 32768)
    models.push({
      id: name, contextWindow, maxTokens: Math.min(4096, Math.floor(contextWindow / 2)),
      input: info.capabilities.includes('vision') ? ['text', 'image'] : ['text'],
    })
  }
  if (!models.length) throw new Error('No eligible local completion model. Check ollama list and WISH_OLLAMA_MODEL.')
  return route('ollama-local', 'Ollama Local', ollama, models)
}
