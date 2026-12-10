// Deterministic model replies for an isolated red-to-green coding exercise.
import { LlmAdapter } from '@deepseek-ai/dsh-llm'

const shell = process.platform === 'win32' ? 'pwsh' : 'bash'
const steps = [
  ['read', { file_path: 'sum.cjs' }],
  [shell, { command: 'node check.cjs', description: 'Reproduce the failing addition check' }],
  ['edit', { file_path: 'sum.cjs', old_string: 'a - b', new_string: 'a + b' }],
  [shell, { command: 'node check.cjs', description: 'Check addition after the edit' }],
  [shell, { command: 'node .agents/skills/wish-review/review.mjs', description: 'Inspect the tracked change' }],
]

class ReviewFixture extends LlmAdapter {
  async * stream({ messages }) {
    const results = messages.filter(message => message.role === 'tool')
    const step = steps[results.length]
    if (step) {
      const [name, args] = step
      const id = 'review-' + results.length
      const raw = JSON.stringify(args)
      yield { type: 'block-start', index: 0, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: raw }
      yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: raw } }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
      return
    }
    const text = 'Fixture finished. Inspect the tool outcomes and working tree.'
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text }
    yield { type: 'block-end', index: 0, block: { type: 'text', text } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

export const name = 'wish-review-fixture'
export const inject = ['llm']
export function apply(ctx) {
  ctx.llm.registerAdapter(['wish-review-fixture'], new ReviewFixture())
}
