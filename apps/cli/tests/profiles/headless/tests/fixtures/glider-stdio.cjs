// A minimal protocol peer. The launcher invokes Node with "mcp --offline".
const { createInterface } = require('node:readline')
if (process.argv.length !== 3 || process.argv[2] !== '--offline') process.exit(2)
createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined) return
  const results = {
    initialize: { protocolVersion: '2025-06-18', serverInfo: { name: 'fixture', version: '1' }, capabilities: { tools: {} } },
    'tools/list': { tools: [{ name: 'rehearse', description: 'Check a route offline.',
      inputSchema: { type: 'object', properties: { goal: { type: 'string' } }, required: ['goal'] },
      annotations: { readOnlyHint: true, openWorldHint: false } }] },
    'tools/call': { content: [{ type: 'text', text: JSON.stringify({
      route: 'flight', acted: false, authorized: false, request: params?.arguments,
    }) }] },
  }
  console.log(JSON.stringify({ jsonrpc: '2.0', id, result: results[method] ?? {} }))
})
