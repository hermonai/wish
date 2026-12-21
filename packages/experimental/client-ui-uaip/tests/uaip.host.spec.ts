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
import { loadProfile, sha256, UaipError, verifyApproval, verifyReceipt } from '../src/uaip.ts'

interface Vectors {
  readonly key: string
  readonly receipt: { readonly receipt: { readonly text: string }; readonly scope_text: string }
  readonly approval: { readonly scope: string; readonly scope_text: string }
  readonly refuse: readonly { readonly why: string; readonly receipt: unknown; readonly key?: string }[]
}

const vectors = JSON.parse(await readFile(new URL('./fixtures/uaip-1.vectors.json', import.meta.url), 'utf8')) as Vectors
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

async function profile(gatewayUrl: string, mode = 0o600): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'wish-uaip-'))
  onTestFinished(async () => { await rm(root, { recursive: true, force: true }) })
  const path = join(root, 'wish.json')
  await writeFile(path, JSON.stringify({
    schema: 'uaip/profile-1', gateway: gatewayUrl, public_key: vectors.key, seats: [{ name: 'hermes', token: TOKEN }],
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
