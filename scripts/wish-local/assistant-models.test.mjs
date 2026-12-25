/** Exercise the local assistant catalog without a live server or model downloads. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assistantModels } from './assistant-models.mjs'

const installed = { name: 'tiny:latest', size: 512 }
const text = { capabilities: ['completion'] }
const native = { hermonModel: 'local-qwen' }

test('unifies installed text and image models while retaining exact names and conservative limits', async () => {
  const calls = []
  const result = await assistantModels({}, async (url, body) => {
    calls.push([url, body])
    if (!body) return { models: [installed, installed, { name: 'vision', size: 100 }] }
    if (body.model === installed.name) return text
    return { capabilities: ['completion', 'vision'], model_info: { 'general.architecture': 'v', 'v.context_length': 65536 } }
  })
  assert.equal(result.model, installed.name)
  assert.deepEqual(calls, [
    ['http://127.0.0.1:11434/api/tags', undefined],
    ['http://127.0.0.1:11434/api/show', { model: installed.name }],
    ['http://127.0.0.1:11434/api/show', { model: 'vision' }],
  ])
  assert.deepEqual(Object.keys(result.providers), ['ollama-local'])
  assert.deepEqual(result.providers[result.provider].models, [
    { id: installed.name, contextWindow: 4096, maxTokens: 2048, input: ['text'] },
    { id: 'vision', contextWindow: 32768, maxTokens: 4096, input: ['text', 'image'] },
  ])
})

test('a missing or unsupported exact pin never falls through to another model', async () => {
  for (const info of [null, { capabilities: ['embedding'] }, { ...text, remote_host: 'external' },
    { ...text, remote_model: 'remote' }, { ...text, model_info: { 'general.architecture': 'v', 'v.context_length': 1 } }]) {
    await assert.rejects(assistantModels({ ollamaModel: installed.name }, async (_, body) => {
      if (!body) return { models: [installed, { name: 'other', size: 100 }] }
      assert.equal(body.model, installed.name)
      return info
    }), /No eligible/)
  }
  await assert.rejects(assistantModels({ ollamaModel: 'missing' }, async () => ({ models: [installed] })), /No eligible/)
})

test('rejects ambiguous choices, paths, URLs and remote aliases before contacting a service', async () => {
  const unexpected = async () => assert.fail('unexpected request')
  await assert.rejects(assistantModels({ ...native, ollamaModel: installed.name }, unexpected), /only one/)
  await assert.rejects(assistantModels({ ollamaModel: '' }, unexpected), /empty/)
  for (const hermonModel of ['', 'x/cloud', 'remote-cloud', 'https://example.invalid', '../model', 'gpt-4', 'model\n']) {
    await assert.rejects(assistantModels({ hermonModel }, unexpected), /local Hermon/)
  }
})

const localInfo = { ...text, details: { runner: 'hermon', context_length: 32768 } }
const loaded = { model: native.hermonModel, done: true, done_reason: 'load' }

test('native discovery and finite warm-up use the same local-only route as chat', async () => {
  const calls = []
  const result = await assistantModels(native, async (url, body, timeoutMs) => {
    calls.push([url, body, timeoutMs])
    return calls.length === 1 ? localInfo : loaded
  })
  const base = 'http://127.0.0.1:11435/native'
  assert.deepEqual(calls, [
    [base + '/api/show', { model: native.hermonModel }, undefined],
    [base + '/api/chat', { model: native.hermonModel, messages: [], stream: false, keep_alive: '5m', options: { num_ctx: 4096 } }, 60000],
  ])
  assert.deepEqual(Object.keys(result.providers), ['hermon-local'])
  const route = result.providers[result.provider]
  assert.equal(route.baseURL, base + '/v1')
  assert.deepEqual(route.models, [{
    id: native.hermonModel, input: ['text'], contextWindow: 4096, maxTokens: 1024, compat: { maxTokensField: 'max_tokens' },
  }])
})

test('listing exact tagged models reads only metadata and respects smaller contexts', async () => {
  const catalog = await assistantModels({ hermonModel: 'qwen3:0.6b', hermonPort: '12480', listOnly: true }, async (url, body) => {
    assert.equal(url, 'http://127.0.0.1:12480/native/api/show')
    assert.deepEqual(body, { model: 'qwen3:0.6b' })
    return { ...text, details: { runner: 'hermon', context_length: 512 } }
  })
  const [model] = catalog.providers[catalog.provider].models
  assert.equal(model.contextWindow, 512)
  assert.equal(model.maxTokens, 128)
})

test('untrusted endpoints, proxy metadata and incomplete loads stop startup', async () => {
  for (const hermonPort of ['0', '65536', '11435@host', '11/path', '']) {
    await assert.rejects(assistantModels({ ...native, hermonPort }, async () => assert.fail()), /port/)
  }
  await assert.rejects(assistantModels({ hermonPort: '11435' }, async () => assert.fail()), /model/)
  for (const info of [null, text, { ...localInfo, remote_host: 'external' }, { ...localInfo, capabilities: ['embedding'] },
    { ...text, details: { runner: 'hermon', context_length: -1 } }]) {
    await assert.rejects(assistantModels(native, async () => info), /installed Hermon/)
  }
  for (const reply of [null, { ...loaded, model: 'other' }, { ...loaded, done: false }, { ...loaded, done_reason: 'stop' }]) {
    await assert.rejects(assistantModels(native, async url => url.endsWith('/show') ? localInfo : reply), /load/)
  }
})

test('an offline local service ends selection without any other request', async () => {
  for (const selection of [native, {}]) {
    const calls = []
    await assert.rejects(assistantModels(selection, async url => {
      calls.push(url)
      throw new Error('offline')
    }), /offline/)
    assert.equal(calls.length, 1)
    assert.ok(calls[0].startsWith('http://127.0.0.1:'))
  }
})
