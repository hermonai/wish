// Stdio MCP adapter to the native reviewer. No shell, desktop access or execution mode.
import { execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'

const tool = {
  name: 'review',
  description: 'Preview Glide commands on macOS without acting. Example lines: [\'open "Google Chrome"\'].',
  annotations: { readOnlyHint: true, openWorldHint: false },
  inputSchema: {
    type: 'object', required: ['lines'], additionalProperties: false,
    properties: { lines: { type: 'array', minItems: 1, maxItems: 32, items: { type: 'string', maxLength: 1024 } } },
  },
}

function respond(method, params) {
  if (method === 'initialize') return {
    protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'glide', version: '1.0.0' },
  }
  if (method === 'ping') return {}
  if (method === 'tools/list') return { tools: [tool] }
  if (method !== 'tools/call' || params?.name !== tool.name) return undefined
  const args = params.arguments
  const lines = args?.lines
  try {
    if (!Array.isArray(lines) || !lines.length || lines.length > 32 || Object.keys(args).length !== 1
      || lines.some(line => typeof line !== 'string' || line.length > 1024 || /[\r\n]/.test(line))) throw new Error()
    const input = JSON.stringify({ platform: 'macos', mode: 'dry-run', width: 1600, height: 900, lines })
    const text = execFileSync(process.argv[2], [], { input, encoding: 'utf8', timeout: 5000, maxBuffer: 262144, env: {}, stdio: 'pipe' })
    const result = JSON.parse(text)
    if (result.authorized !== false || result.preview_only !== true) throw new Error()
    return { content: [{ type: 'text', text }] }
  } catch {
    return { isError: true, content: [{ type: 'text', text: 'Glide could not preview these command lines.' }] }
  }
}

for await (const line of createInterface({ input: process.stdin })) {
  let id = null
  try {
    const request = JSON.parse(line)
    if (request.id === undefined) continue
    id = request.id
    const result = respond(request.method, request.params)
    const reply = result ? { result } : { error: { code: -32601, message: 'Unknown method' } }
    console.log(JSON.stringify({ jsonrpc: '2.0', id, ...reply }))
  } catch {
    console.log(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid request' } }))
  }
}
