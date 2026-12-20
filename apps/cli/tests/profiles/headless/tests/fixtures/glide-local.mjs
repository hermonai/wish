// Scripted responses keep the MCP integration exercise independent of Ollama.
import { LlmAdapter } from '@deepseek-ai/dsh-llm'

class LocalModel extends LlmAdapter {
  async * stream({ messages }) {
    if (!messages.some(message => message.role === 'tool')) {
      const id = 'preview'
      const name = 'mcp__glide__review'
      const raw = JSON.stringify({ lines: ['open "Google Chrome"'] })
      yield { type: 'block-start', index: 0, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: raw }
      yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: raw } }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
      return
    }
    const text = 'Review the route in the tool result.'
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text }
    yield { type: 'block-end', index: 0, block: { type: 'text', text } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}
export const name = 'local-fixture'
export const inject = ['llm']
export function apply(ctx) {
  ctx.llm.registerAdapter(['local-fixture'], new LocalModel())
}
