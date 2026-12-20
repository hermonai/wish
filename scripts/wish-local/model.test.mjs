/** Exercise the same selection path as Web and headless without a model service. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { candidates, supportsWorkspace } from './model.mjs'

const small = { name: 'qwen3.5:4b-mxfp8', size: 6 }
const large = { name: 'qwen3.8:27b-dflash2-nvfp4', size: 19 }
const capabilities = ['completion', 'tools', 'vision']

test('prefers a tested model with room for context and honors an exact pin', () => {
  const tags = { models: [small, large, { name: 'giant', size: 36 }] }
  assert.deepEqual(candidates(tags, undefined, 32), [large.name, small.name])
  assert.deepEqual(candidates(tags, undefined, 16), [small.name])
  assert.deepEqual(candidates(tags, small.name, 32), [small.name])
  assert.deepEqual(candidates(tags, 'absent', 32), [])
  assert.throws(() => candidates({}, undefined, 32), /listing/)
})

test('explicit pins cannot select remote, empty, malformed or non-visual models', () => {
  for (const extra of [{ remote_host: 'host' }, { remote_model: 'external' }, { size: 0 }, { name: 'a:cloud' },
    { name: '../other' }, { name: 'name\n' }, { size: '12' }]) {
    const model = { ...small, ...extra }
    assert.deepEqual(candidates({ models: [model] }, model.name, 32), [])
  }
  assert.equal(supportsWorkspace({ capabilities }), true)
  for (const key of capabilities) {
    assert.equal(supportsWorkspace({ capabilities: capabilities.filter(name => name !== key) }), false)
  }
  assert.equal(supportsWorkspace({ capabilities, remote_model: 'remote' }), false)
  assert.equal(supportsWorkspace(null), false)
})
