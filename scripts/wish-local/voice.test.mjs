/** Local speech contract. No microphone, model download or desktop permissions. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply } from './voice.mjs'
import { recognize } from './voice-process.mjs'

test('registers one local provider and returns the registry disposer to Cordis', () => {
  const dispose = async () => {}
  const registered = []
  apply({
    effect: start => assert.equal(start(), dispose),
    speechToText: { register(provider) { registered.push(provider); return dispose } },
  })
  assert.equal(registered.length, 1)
  assert.equal(registered[0].info.id, 'wish-local')
  assert.equal(registered[0].info.location, 'host-local')
  assert.equal(registered[0].info.name, 'Glide')
  assert.ok(registered[0].info.languages.includes('auto'))
})

test('passes binary audio over stdin without exposing model credentials', async () => {
  const run = `const fs = require('node:fs')
    const bytes = fs.readFileSync(0)
    console.log(JSON.stringify({bytes: [...bytes], offline: process.env.HF_HUB_OFFLINE,
      unexpected: Object.keys(process.env).filter(key => /API_KEY|TOKEN/.test(key))}))`
  const input = Uint8Array.of(0, 1, 255, 13, 10)
  const reply = await recognize(process.execPath, ['-e', run], AbortSignal.timeout(10000), input)
  assert.deepEqual(reply, { bytes: [...input], offline: '1', unexpected: [] })
})

test('interrupts a pending recognizer and rejects an already cancelled request', async () => {
  const controller = new AbortController()
  const args = ['-e', 'setInterval(() => {}, 1000)']
  const pending = recognize(process.execPath, args, controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  await assert.rejects(recognize(process.execPath, args, controller.signal), { name: 'AbortError' })
})

test('a malformed result or failed executable cannot expose partial text', async () => {
  for (const code of ["console.log('partial')", "console.error('private'); process.exit(1)"]) {
    await assert.rejects(recognize(process.execPath, ['-e', code], AbortSignal.timeout(10000)),
      error => error.message.startsWith('Local speech recognition unavailable') && !/partial|private/.test(error.message))
  }
})
