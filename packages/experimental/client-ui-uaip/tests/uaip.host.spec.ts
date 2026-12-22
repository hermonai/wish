import { generateKeyPairSync, sign } from 'node:crypto'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { expect, it, onTestFinished } from 'vitest'
import UaipPanelController from '../src/index.ts'
import type { MissionView } from '../src/types.ts'
import { loadProfile, sha256, UaipError, verifyApproval, verifyInput, verifyReceipt } from '../src/uaip.ts'

interface Vectors {
  readonly key: string
  readonly receipt: { readonly receipt: { readonly text: string }; readonly scope_text: string }
  readonly approval: { readonly scope: string; readonly scope_text: string }
  readonly refuse: readonly { readonly why: string; readonly receipt: unknown; readonly key?: string }[]
}

const vectors = JSON.parse(await readFile(new URL('./fixtures/uaip-1.vectors.json', import.meta.url), 'utf8')) as Vectors
interface Proof {
  receipt: { readonly receipt: { readonly text: string }; readonly scope_text: string }
  readonly input: { readonly mission: string; readonly sha256: string; text: string }
}
const carried = JSON.parse(await readFile(new URL('./fixtures/mission-input-1.vectors.json', import.meta.url), 'utf8')) as {
  readonly key: string
  readonly proof: Proof
  readonly refuse: readonly { readonly name: string; readonly set: readonly (readonly [readonly string[], unknown])[] }[]
}
const TOKEN = `hk_${'a'.repeat(64)}`
const { privateKey } = generateKeyPairSync('ed25519')

type Handler = (request: IncomingMessage, response: ServerResponse, body: string) => void

/** A gateway that answers from a table; anything absent is not found. */
async function gateway(routes: Record<string, Handler>): Promise<string> {
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (part: Buffer) => { body += part.toString() })
    request.on('end', () => {
      const route = routes[`${request.method} ${request.url}`]
      if (request.headers.authorization !== `Bearer ${TOKEN}`) json({ error: 'denied' }, 403)(request, response, body)
      else (route ?? json({ error: 'not_found' }, 404))(request, response, body)
    })
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  onTestFinished(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

function json(value: unknown, status = 200): Handler {
  return (_request, response) => {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(value))
  }
}

async function profile(gatewayUrl: string, mode = 0o600, key = vectors.key): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'wish-uaip-'))
  onTestFinished(async () => { await rm(root, { recursive: true, force: true }) })
  const path = join(root, 'wish.json')
  await writeFile(path, JSON.stringify({
    schema: 'uaip/profile-1', gateway: gatewayUrl, public_key: key, seats: [{ name: 'hermes', token: TOKEN }],
  }))
  await chmod(path, mode)
  return path
}

async function panelOf(path: string): Promise<UaipPanelController> {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await ctx.plugin(UaipPanelController, { profile: path, refreshMs: 250 })
  return ctx.uaipPanel
}

async function first<V>(stream: AsyncIterable<V>, wanted: (value: V) => boolean = () => true): Promise<V> {
  for await (const value of stream) if (wanted(value)) return value
  throw new Error('the stream ended first')
}

const AGENT = {
  id: 'hermes.review', name: 'HERMES', industry: 'commerce', version: '0.1.0', package: 'b'.repeat(64), instructions: 'Review coverage.',
  skills: [], workflow: ['read', 'review'], qualification: 'synthetic', knowledge: [{ id: 'hermes.coverage', version: '1.0.0' }],
}
const WHO = { ecosystem: 'hermes', role: 'requester', can: ['start', 'cancel', 'note'] }

function record(state: string, notes: unknown[] = []): object {
  return {
    id: 'm1', ecosystem: 'hermes', state, scope: vectors.approval.scope, created: 1, deadline: 2, objective: 'Review coverage.',
    reason: null, notes,
  }
}

function frames(state: string): Handler {
  return (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' })
    const event = { id: 1, type: 'mission.submitted', at: 1, data: { surface: 'wish' } }
    response.write(`id: 1\nevent: mission.submitted\ndata: ${JSON.stringify(event)}\n\n`)
    response.end(`event: state\ndata: ${JSON.stringify({ state, seq: 1 })}\n\n`)
  }
}

it('accepts the published receipt and approval and refuses every altered one', () => {
  expect(verifyReceipt(vectors.receipt, vectors.key).result.finding).toHaveProperty('board', 'eligible for review')
  expect(verifyApproval(vectors.approval).scope).toBe(vectors.approval.scope)
  expect(vectors.refuse).toHaveLength(8)
  for (const { why, receipt, key } of vectors.refuse) {
    expect(() => verifyReceipt(receipt, key ?? vectors.key), why).toThrow(UaipError)
  }
  expect(() => verifyApproval({ ...vectors.approval, scope_text: `${vectors.approval.scope_text} ` })).toThrow('untrusted')
  const unknown = vectors.approval.scope_text.replace('read-only/exact-approval-1', 'consequential/1')
  expect(() => verifyApproval({ scope: sha256(unknown), scope_text: unknown })).toThrow('untrusted')
})

it('reads only an owner-only profile for a loopback gateway', async () => {
  await expect(loadProfile(await profile('http://127.0.0.1:1', 0o644))).rejects.toThrow('denied')
  await expect(loadProfile(await profile('http://example.com:80'))).rejects.toThrow()
  expect((await loadProfile(await profile('http://127.0.0.1:1'))).map(seat => seat.name)).toEqual(['hermes'])
})

it('says whether it is unconnected, offline or ready', async () => {
  const signal = AbortSignal.timeout(10_000)
  expect(await first((await panelOf('')).follow(signal))).toEqual({ connection: 'unset', workspaces: [], missions: [] })
  expect(await first((await panelOf(await profile('http://127.0.0.1:1'))).follow(signal))).toMatchObject({
    connection: 'offline', workspaces: [{ ecosystem: 'hermes', can: [], error: 'unavailable' }],
  })
  const url = await gateway({
    'GET /uaip/1/context': json(WHO),
    'GET /uaip/1/agents': json({ agents: [AGENT] }),
    'GET /uaip/1/missions': json({ missions: [{ id: 'm1', ecosystem: 'hermes', state: 'running', created: 1 }] }),
  })
  const board = await first((await panelOf(await profile(url))).follow(signal))
  expect(board).toMatchObject({ connection: 'ready', missions: [{ id: 'm1', state: 'running' }], workspaces: [{ can: WHO.can, error: null }] })
  expect(JSON.stringify(board)).not.toContain(TOKEN)
})

it('shows a completed mission with its checked receipt and drops a note it cannot check', async () => {
  const text = JSON.stringify({ schema: 'maple/note-1', kind: 'message', surface: 'wish', text: 'forged', at: 1 })
  const forged = { text, signature: sign(null, Buffer.from(text), privateKey).toString('hex') }
  const url = await gateway({
    'GET /uaip/1/missions/m1/events': frames('completed'),
    'GET /uaip/1/missions/m1': json(record('completed', [forged])),
    'GET /uaip/1/missions/m1/approval': json(vectors.approval),
    'GET /uaip/1/missions/m1/receipt': json(vectors.receipt),
  })
  const panel = await panelOf(await profile(url))
  const view: MissionView = await first(panel.watch('hermes', 'm1', AbortSignal.timeout(10_000)))
  expect(view).toMatchObject({ state: 'completed', notes: [], events: [{ id: 1, surface: 'wish' }], approval: { tool: 'hermes.run' } })
  if (view.receipt === null || view.receipt === 'untrusted') throw new Error('expected a checked receipt')
  expect(view.receipt.finding).toEqual([
    { name: 'board', value: 'eligible for review' }, { name: 'dissent', value: '—' }, { name: 'order', value: 'false' },
  ])
})

it('accepts the published data and receipt and refuses every altered one', () => {
  const { proof, key } = carried
  const { body } = verifyApproval({ scope: sha256(proof.receipt.scope_text), scope_text: proof.receipt.scope_text })
  expect(verifyInput(proof.input, body).body.claim).toEqual({ count: 4, total: 30 })
  expect(() => verifyInput({ ...proof.input, text: `${proof.input.text} ` }, body)).toThrow('untrusted')
  expect(() => verifyInput(proof.input, { ...body, input: '0'.repeat(64) })).toThrow('untrusted')
  expect(verifyReceipt(proof.receipt, key, proof.input.text).result.finding).toEqual({ count: 4, total: 30 })
  // Without the data, and for a mission that carries none, the receipt proves nothing.
  expect(() => verifyReceipt(proof.receipt, key)).toThrow('untrusted')
  expect(() => verifyReceipt(vectors.receipt, vectors.key, proof.input.text)).toThrow('untrusted')
  // The rules about the subject belong to the product, not to this page.
  const refuse = carried.refuse.filter(({ set }) => set.every(([path]) => path[0] !== 'subject'))
  expect(refuse).toHaveLength(8)
  for (const { name, set } of refuse) {
    const changed = structuredClone(proof)
    for (const [path, value] of set) {
      if (path[0] === 'receipt') changed.receipt = value as Proof['receipt']
      else changed.input.text = value as string
    }
    expect(() => verifyReceipt(changed.receipt, key, changed.input.text), name).toThrow(UaipError)
  }
  const { input: _input, ...bare } = JSON.parse(proof.receipt.scope_text) as Record<string, unknown>
  const unnamed = JSON.stringify(bare)
  expect(() => verifyApproval({ scope: sha256(unnamed), scope_text: unnamed })).toThrow('untrusted')
})

it('shows the data a mission carries, and only when it is what the scope covers', async () => {
  const { proof, key } = carried
  const scope = { scope: sha256(proof.receipt.scope_text), scope_text: proof.receipt.scope_text }
  const watch = async (input: unknown): Promise<MissionView> => {
    const url = await gateway({
      'GET /uaip/1/missions/m1/events': frames('completed'),
      'GET /uaip/1/missions/m1': json(record('completed')),
      'GET /uaip/1/missions/m1/approval': json(scope),
      'GET /uaip/1/missions/m1/input': json(input),
      'GET /uaip/1/missions/m1/receipt': json(proof.receipt),
    })
    return await first((await panelOf(await profile(url, 0o600, key))).watch('hermes', 'm1', AbortSignal.timeout(10_000)))
  }
  const view = await watch(proof.input)
  expect(view.input).toMatchObject({ synthetic: true, claim: [{ name: 'count', value: '4' }, { name: 'total', value: '30' }], text: proof.input.text })
  expect(view.receipt).toMatchObject({ finding: [{ name: 'count', value: '4' }, { name: 'total', value: '30' }] })
  expect(await watch({ ...proof.input, text: proof.input.text.replace('30', '31') })).toMatchObject({ input: 'untrusted', receipt: 'untrusted' })
})

it('gives every nested value of a claim its own row', async () => {
  const claim = { result: { 平均: '27.39℃', 最高: '28.97℃, 高于28℃: 0小时' }, rooms: ['A', 'B'], none: {} }
  const text = JSON.stringify({ ...(JSON.parse(carried.proof.input.text) as Record<string, unknown>), claim })
  const changed = JSON.stringify({ ...(JSON.parse(carried.proof.receipt.scope_text) as Record<string, unknown>), input: sha256(text) })
  const url = await gateway({
    'GET /uaip/1/missions/m1/events': frames('awaiting_approval'),
    'GET /uaip/1/missions/m1': json(record('awaiting_approval')),
    'GET /uaip/1/missions/m1/approval': json({ scope: sha256(changed), scope_text: changed }),
    'GET /uaip/1/missions/m1/input': json({ mission: 'm1', sha256: sha256(text), text }),
  })
  const view = await first((await panelOf(await profile(url))).watch('hermes', 'm1', AbortSignal.timeout(10_000)))
  expect(view.input).toMatchObject({ claim: [
    { name: 'result › 平均', value: '27.39℃' }, { name: 'result › 最高', value: '28.97℃, 高于28℃: 0小时' },
    { name: 'rooms', value: 'A, B' }, { name: 'none', value: '{}' },
  ] })
})

it('withholds the result of a receipt that fails its checks', async () => {
  const url = await gateway({
    'GET /uaip/1/missions/m1/events': frames('completed'),
    'GET /uaip/1/missions/m1': json(record('completed')),
    'GET /uaip/1/missions/m1/approval': json(vectors.approval),
    'GET /uaip/1/missions/m1/receipt': json(vectors.refuse[0]?.receipt),
  })
  const panel = await panelOf(await profile(url))
  expect((await first(panel.watch('hermes', 'm1', AbortSignal.timeout(10_000)))).receipt).toBe('untrusted')
})

it('keeps the last known state when the gateway stops answering', async () => {
  let up = true
  const guard = (handler: Handler): Handler => (request, response, body) => {
    if (up) handler(request, response, body)
    else request.socket.destroy()
  }
  const url = await gateway({
    'GET /uaip/1/missions/m1/events': guard(frames('awaiting_approval')),
    'GET /uaip/1/missions/m1': guard(json(record('awaiting_approval'))),
    'GET /uaip/1/missions/m1/approval': guard(json(vectors.approval)),
  })
  const panel = await panelOf(await profile(url))
  const seen: boolean[] = []
  for await (const view of panel.watch('hermes', 'm1', AbortSignal.timeout(10_000))) {
    seen.push(view.offline)
    up = false
    if (view.offline) break
  }
  expect(seen.at(-1)).toBe(true)
})

it('sends the exact scope with a decision and reports refusals and lost answers apart', async () => {
  const sent: unknown[] = []
  const url = await gateway({
    'POST /uaip/1/missions/m1/approval': (request, response, body) => {
      sent.push(JSON.parse(body))
      json(record('approved'))(request, response, body)
    },
    'POST /uaip/1/missions/m2/approval': json({ error: 'denied' }, 403),
    'POST /uaip/1/missions/m3/approval': (request) => { request.socket.destroy() },
  })
  const panel = await panelOf(await profile(url))
  const signal = AbortSignal.timeout(10_000)
  const decide = (missionId: string, ecosystem = 'hermes'): Promise<void> =>
    panel.decide({ ecosystem, missionId, scope: vectors.approval.scope, decision: 'approve' }, signal)
  await decide('m1')
  expect(sent).toEqual([{ scope: vectors.approval.scope, decision: 'approve' }])
  await expect(decide('m2')).rejects.toMatchObject({ code: 'uaip/failed', details: { reason: 'denied' } })
  await expect(decide('m3')).rejects.toMatchObject({ code: 'uaip/failed', details: { reason: 'uncertain' } })
  await expect(decide('m1', 'demeter')).rejects.toMatchObject({ code: 'uaip/failed', details: { reason: 'denied' } })
})
