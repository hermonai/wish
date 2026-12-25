/** Local text generation for the Assistant preset. Discovery never installs or mutates a model. */
import { totalmem } from 'node:os'
import { candidates } from './model.mjs'

const ollama = 'http://127.0.0.1:11434'

async function query(url, body, timeoutMs = 15000) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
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
 * Pin all Hermon operations to the native namespace. Ordinary tags and
 * completions may include proxy routes, even after successful discovery.
 * @param {{ hermonModel?: string, hermonPort?: string, ollamaModel?: string, listOnly?: boolean }} selection Local alias and optional loopback port, or Ollama discovery. Listing skips warm-up.
 * @param {typeof query} request Local JSON transport.
 * @returns The selected provider, catalog and default model for the Web overlay.
 */
export async function assistantModels({ hermonModel, hermonPort, ollamaModel, listOnly = false }, request = query) {
  if (hermonModel !== undefined) {
    if (ollamaModel !== undefined) throw new Error('Choose only one local model source.')
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(hermonModel) || hermonModel.includes('..')
      || /cloud/i.test(hermonModel) || /^(claude-|gpt-|o[0-9]|gemini-|grok-)/i.test(hermonModel)) {
      throw new Error('Use a local Hermon model alias without a path or provider prefix.')
    }
    const port = hermonPort ?? '11435'
    if (!/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535) throw new Error('Invalid Hermon port.')
    const hermon = 'http://127.0.0.1:' + port + '/native'
    const info = await request(hermon + '/api/show', { model: hermonModel })
    const capacity = info?.details?.context_length
    if (info?.details?.runner !== 'hermon' || info.remote_host != null || info.remote_model != null
      || !Array.isArray(info.capabilities) || !info.capabilities.includes('completion')
      || !Number.isSafeInteger(capacity) || capacity < 256) {
      throw new Error('Expected an installed Hermon text model on the native endpoint.')
    }
    const contextWindow = Math.min(capacity, 4096)
    if (!listOnly) {
      // A finite lease avoids pinning weights indefinitely after the app closes.
      const loaded = await request(hermon + '/api/chat', {
        model: hermonModel, messages: [], stream: false, keep_alive: '5m', options: { num_ctx: contextWindow },
      }, 60000)
      if (loaded?.model !== hermonModel || loaded.done !== true || loaded.done_reason !== 'load') {
        throw new Error('Hermon could not load the selected local model.')
      }
    }
    return route('hermon-local', 'Hermon Local', hermon, [{
      id: hermonModel, input: ['text'], contextWindow, maxTokens: Math.min(1024, Math.floor(contextWindow / 4)),
      compat: { maxTokensField: 'max_tokens' },
    }])
  }
  if (hermonPort !== undefined) throw new Error('Choose a Hermon model when setting its port.')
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
