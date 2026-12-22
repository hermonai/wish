/**
 * UAIP 1 client: loopback HTTP and Server-Sent Events, with every signature
 * and digest checked here instead of trusted. The contract and its test
 * vectors live in `hermonai/specs`.
 */
import { createHash, createPublicKey, verify } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { HarnessError } from '@deepseek-ai/dsh-error'
import type { UaipErrorCode } from './types.ts'

/** A UAIP request that did not succeed. */
export class UaipError extends HarnessError {
  /** The UAIP 1 error code. */
  override readonly code: UaipErrorCode

  /**
   * @param code - why the platform could not serve the request.
   * @param options - standard `cause` chaining.
   */
  constructor(code: UaipErrorCode, options?: ErrorOptions) {
    super(`UAIP request failed: ${code}`, code, options)
    this.code = code
  }
}

const hex64 = z.string().regex(/^[0-9a-f]{64}$/)
const missionState = z.enum([
  'awaiting_approval', 'approved', 'running', 'completed', 'suspended', 'rejected', 'cancelled', 'expired', 'stale',
])
const signedText = z.object({ text: z.string(), signature: z.string().regex(/^[0-9a-f]{128}$/) }).strict()
const failure = z.object({ error: z.enum(['denied', 'invalid', 'not_found', 'unavailable', 'uncertain']) })

const profile = z.object({
  schema: z.literal('uaip/profile-1'),
  gateway: z.string().regex(/^http:\/\/127\.0\.0\.1:\d{1,5}$/),
  public_key: hex64,
  seats: z.array(z.object({ name: z.string().min(1), token: z.string().regex(/^hk_[0-9a-f]{64}$/) }).strict()).min(1),
}).strict()

const context = z.object({
  ecosystem: z.string(),
  role: z.string(),
  can: z.array(z.enum(['start', 'approve', 'cancel', 'note', 'execute', 'publish'])),
})
const agents = z.object({
  agents: z.array(z.object({
    id: z.string(), name: z.string(), industry: z.string(), version: z.string(), package: hex64, instructions: z.string(),
    skills: z.array(z.string()), workflow: z.array(z.string()), qualification: z.string(),
    knowledge: z.array(z.object({ id: z.string(), version: z.string() })), policy: z.string().optional(),
  })),
})
const missions = z.object({
  missions: z.array(z.object({ id: z.string(), ecosystem: z.string(), state: missionState, created: z.number() })),
})
const detail = z.object({
  id: z.string(), ecosystem: z.string(), state: missionState, scope: hex64.nullable(), created: z.number(),
  deadline: z.number().nullable(), objective: z.string().nullable(), reason: z.string().nullable(), notes: z.array(signedText),
})
const event = z.object({ id: z.number().int(), type: z.string(), at: z.number(), data: z.record(z.string(), z.json()) })
const snapshot = z.object({ state: missionState, seq: z.number().int() })
const approval = z.object({ scope: hex64, scope_text: z.string() })
const receipt = z.object({ key: hex64, receipt: signedText, approval: signedText, scope_text: z.string() })

const missionInput = z.object({ mission: z.string(), sha256: hex64, text: z.string().max(48_000) })
const inputBody = z.object({
  schema: z.literal('maple/input-1'), title: z.string().min(1).max(200), synthetic: z.boolean(),
  subject: z.object({ id: z.string(), sha256: hex64 }).strict(),
  fields: z.record(z.string(), z.json()), claim: z.record(z.string(), z.json()),
}).strict()

/** The policy of a mission that carries a product's own data and the result it claims. */
export const CARRIED = 'read-only/exact-input-1'

const person = z.object({ user: z.string() })
const scopeBody = z.object({
  // A later policy may allow effects this page cannot describe, so an unknown one is refused.
  policy: z.enum(['read-only/exact-approval-1', CARRIED]),
  /** Digest of what the check runs on: the mission's own data, or the package's example. */
  input: hex64,
  agent: z.string(), tool: z.string(), version: z.string(), delegate: z.string(), initiator: person,
  model: z.object({ provider: z.string(), sha256: hex64 }),
  evidence: z.array(z.object({ source: z.string(), text: z.string() })),
})
const grantBody = z.object({ scope: hex64, until: z.number(), reviewer: person })
const receiptBody = z.object({
  schema: z.literal('maple/review-receipt-1'), scope: z.json(), approval: z.object({ body: z.json() }), actor: person,
  completed_at: z.number(), attempts: z.array(z.json()), call: z.object({ tokens: z.number() }),
  result: z.object({ finding: z.record(z.string(), z.json()) }),
})
const noteBody = z.object({
  schema: z.literal('maple/note-1'), kind: z.enum(['message', 'observation']), surface: z.string(), text: z.string(), at: z.number(),
})

/** Text MAPLE signed. */
export type SignedText = z.infer<typeof signedText>
/** One mission's current record. */
export type MissionRecord = z.infer<typeof detail>
/** One logged event. */
export type EventRecord = z.infer<typeof event>
/** One released agent, with the package digest a mission must name. */
export type AgentRecord = z.infer<typeof agents>['agents'][number]
/** The scope an approval covers. */
export type ScopeRecord = z.infer<typeof scopeBody>

/** A frame of a mission's event stream. */
export type Frame =
  | { readonly kind: 'event'; readonly event: EventRecord }
  | { readonly kind: 'state'; readonly state: z.infer<typeof snapshot> }

/**
 * Digest of an exact text.
 * @param text - the text as it was sent.
 * @returns SHA-256 in lowercase hex.
 */
export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

/** The DER prefix that turns a raw Ed25519 key into a public key Node can load. */
const ED25519_SPKI = Buffer.from('302a300506032b6570032100', 'hex')

/** Parse signed text only after its signature holds. */
function open<S extends z.ZodType>(signed: SignedText, key: string, schema: S): z.infer<S> {
  const loaded = createPublicKey({ key: Buffer.concat([ED25519_SPKI, Buffer.from(key, 'hex')]), format: 'der', type: 'spki' })
  if (!verify(null, Buffer.from(signed.text), loaded, Buffer.from(signed.signature, 'hex'))) throw new UaipError('untrusted')
  return schema.parse(JSON.parse(signed.text))
}

function trusted<T>(check: () => T): T {
  try {
    return check()
  } catch (error) {
    if (error instanceof UaipError) throw error
    throw new UaipError('untrusted', { cause: error })
  }
}

/**
 * Check that the scope a person will read is the scope they would approve.
 * @param value - an `ApprovalRequest`.
 * @returns the scope parsed from the approved text, with its digest.
 */
export function verifyApproval(value: unknown): { readonly scope: string; readonly body: ScopeRecord } {
  return trusted(() => {
    const found = approval.parse(value)
    if (sha256(found.scope_text) !== found.scope) throw new UaipError('untrusted')
    return { scope: found.scope, body: scopeBody.parse(JSON.parse(found.scope_text)) }
  })
}

/**
 * Check that the data a person will read is the data the scope covers.
 * @param value - a `MissionInput`.
 * @param scope - the scope, already checked against its digest.
 * @returns the exact text and what it holds.
 */
export function verifyInput(value: unknown, scope: ScopeRecord): { readonly text: string; readonly body: z.infer<typeof inputBody> } {
  return trusted(() => {
    const { text, sha256: digest } = missionInput.parse(value)
    if (scope.policy !== CARRIED || sha256(text) !== digest || digest !== scope.input) throw new UaipError('untrusted')
    return { text, body: inputBody.parse(JSON.parse(text)) }
  })
}

/**
 * Check an `ExecutionReceipt` as the contract requires.
 * @param value - the receipt.
 * @param key - MAPLE's key from the operator's profile.
 * @param input - the exact data of a mission that carries its own; without it such a receipt proves nothing.
 * @returns the signed receipt body.
 */
export function verifyReceipt(value: unknown, key: string, input?: string): z.infer<typeof receiptBody> {
  return trusted(() => {
    const found = receipt.parse(value)
    const body = open(found.receipt, key, receiptBody)
    const grant = open(found.approval, key, grantBody)
    const scope = scopeBody.parse(JSON.parse(found.scope_text))
    const people = new Set([scope.initiator.user, grant.reviewer.user, scope.delegate])
    const holds = found.key === key
      && sha256(found.scope_text) === grant.scope
      && isDeepStrictEqual(body.scope, JSON.parse(found.scope_text))
      && isDeepStrictEqual(body.approval.body, JSON.parse(found.approval.text))
      && body.actor.user === scope.delegate
      && people.size === 3
      && body.completed_at < grant.until
      && (scope.policy === CARRIED) === (input !== undefined)
      && (input === undefined
        || (scope.input === sha256(input) && isDeepStrictEqual(body.result.finding, inputBody.parse(JSON.parse(input)).claim)))
    if (!holds) throw new UaipError('untrusted')
    return body
  })
}

/**
 * Check a note's signature.
 * @param value - the signed note.
 * @param key - MAPLE's key from the operator's profile.
 * @returns what was said, by which surface, and when.
 */
export function verifyNote(value: SignedText, key: string): z.infer<typeof noteBody> {
  return trusted(() => open(value, key, noteBody))
}

/** Split a Server-Sent Events body into named frames. */
async function* frames(body: ReadableStream<Uint8Array>): AsyncIterable<{ readonly name: string; readonly data: string }> {
  const decoder = new TextDecoder()
  let pending = ''
  for await (const part of body) {
    pending += decoder.decode(part, { stream: true })
    for (let end = pending.indexOf('\n\n'); end >= 0; end = pending.indexOf('\n\n')) {
      const lines = pending.slice(0, end).split('\n')
      pending = pending.slice(end + 2)
      const field = (name: string): string | undefined => lines.find(line => line.startsWith(`${name}: `))?.slice(name.length + 2)
      const data = field('data')
      if (data !== undefined) yield { name: field('event') ?? 'message', data }
    }
  }
}

/** One identity in one organization. */
export class Seat {
  /** The ecosystem this identity belongs to. */
  readonly name: string
  /** MAPLE's public key from the operator's profile. */
  readonly key: string
  readonly #gateway: string
  readonly #token: string

  constructor(gateway: string, key: string, name: string, token: string) {
    this.#gateway = gateway
    this.#token = token
    this.key = key
    this.name = name
  }

  async #send(path: string, signal: AbortSignal, body?: object, after?: number): Promise<Response> {
    let response: Response
    try {
      response = await fetch(`${this.#gateway}/uaip/1/${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        redirect: 'error',
        signal,
        headers: {
          'Authorization': `Bearer ${this.#token}`,
          ...body === undefined ? {} : { 'Content-Type': 'application/json' },
          ...after === undefined ? {} : { 'Last-Event-ID': String(after) },
        },
        ...body === undefined ? {} : { body: JSON.stringify(body) },
      })
    } catch (error) {
      // A change may have been committed before the connection failed.
      throw new UaipError(body === undefined ? 'unavailable' : 'uncertain', { cause: error })
    }
    if (response.ok) return response
    const said = failure.safeParse(await response.json().catch(() => null))
    throw new UaipError(said.success ? said.data.error : 'unavailable')
  }

  async #read<S extends z.ZodType>(schema: S, path: string, signal: AbortSignal, body?: object): Promise<z.infer<S>> {
    const response = await this.#send(path, signal, body)
    try {
      return schema.parse(await response.json())
    } catch (error) {
      throw new UaipError(body === undefined ? 'unavailable' : 'uncertain', { cause: error })
    }
  }

  /**
   * Read who this identity is and what it may ask for.
   * @param signal - cancellation of the request.
   * @returns the identity's role and abilities.
   */
  async context(signal: AbortSignal): Promise<z.infer<typeof context>> {
    return await this.#read(context, 'context', signal)
  }

  /**
   * List the agents this identity may use.
   * @param signal - cancellation of the request.
   * @returns the released agents.
   */
  async agents(signal: AbortSignal): Promise<AgentRecord[]> {
    return (await this.#read(agents, 'agents', signal)).agents
  }

  /**
   * List the organization's missions.
   * @param signal - cancellation of the request.
   * @returns the missions, newest first.
   */
  async missions(signal: AbortSignal): Promise<z.infer<typeof missions>['missions']> {
    return (await this.#read(missions, 'missions', signal)).missions
  }

  /**
   * Read one mission.
   * @param id - the mission.
   * @param signal - cancellation of the request.
   * @returns its current record.
   */
  async mission(id: string, signal: AbortSignal): Promise<MissionRecord> {
    return await this.#read(detail, `missions/${id}`, signal)
  }

  /**
   * Ask an agent for a mission. The same id never starts twice.
   * @param request - the new id, the released package, and the person's words.
   * @param signal - cancellation of the request.
   * @returns the mission's record.
   */
  async start(request: { id: string; package: string; message: string; surface: string }, signal: AbortSignal): Promise<MissionRecord> {
    return await this.#read(detail, 'missions', signal, request)
  }

  /**
   * Read a mission's scope and check it against its digest.
   * @param id - the mission.
   * @param signal - cancellation of the request.
   * @returns the digest and the scope it covers.
   */
  async approval(id: string, signal: AbortSignal): Promise<ReturnType<typeof verifyApproval>> {
    return verifyApproval(await this.#read(approval, `missions/${id}/approval`, signal))
  }

  /**
   * Read the data a mission carries and check it against the approved scope.
   * @param id - the mission.
   * @param scope - its checked scope.
   * @param signal - cancellation of the request.
   * @returns the exact text and what it holds.
   */
  async input(id: string, scope: ScopeRecord, signal: AbortSignal): Promise<ReturnType<typeof verifyInput>> {
    return verifyInput(await this.#read(missionInput, `missions/${id}/input`, signal), scope)
  }

  /**
   * Record a person's decision about an exact scope.
   * @param id - the mission.
   * @param scope - digest of the scope the person saw.
   * @param decision - what the person decided.
   * @param signal - cancellation of the request.
   */
  async decide(id: string, scope: string, decision: 'approve' | 'reject', signal: AbortSignal): Promise<void> {
    await this.#read(detail, `missions/${id}/approval`, signal, { scope, decision })
  }

  /**
   * Stop a mission this identity asked for.
   * @param id - the mission.
   * @param scope - digest of the scope the person saw.
   * @param signal - cancellation of the request.
   */
  async cancel(id: string, scope: string, signal: AbortSignal): Promise<void> {
    await this.#read(detail, `missions/${id}/cancel`, signal, { scope })
  }

  /**
   * Read a completed mission's receipt and check it.
   * @param id - the mission.
   * @param signal - cancellation of the request.
   * @param input - the exact data of a mission that carries its own.
   * @returns the signed content and the digest of its exact text.
   */
  async receipt(id: string, signal: AbortSignal, input?: string): Promise<ReturnType<typeof verifyReceipt> & { readonly digest: string }> {
    const found = await this.#read(receipt, `missions/${id}/receipt`, signal)
    return { ...verifyReceipt(found, this.key, input), digest: sha256(found.receipt.text) }
  }

  /**
   * Follow a mission until it stops or the connection drops.
   * @param id - the mission.
   * @param after - the last event already seen, or 0.
   * @param signal - observation lifetime.
   * @returns events after that one, and the state after each batch.
   */
  async *events(id: string, after: number, signal: AbortSignal): AsyncIterable<Frame> {
    const response = await this.#send(`missions/${id}/events`, signal, undefined, after)
    if (response.body === null) throw new UaipError('unavailable')
    for await (const { name, data } of frames(response.body)) {
      const value: unknown = JSON.parse(data)
      if (name === 'error') throw new UaipError(failure.parse(value).error)
      yield name === 'state' ? { kind: 'state', state: snapshot.parse(value) } : { kind: 'event', event: event.parse(value) }
    }
  }
}

/**
 * Read an owner-only `uaip/profile-1` file.
 * @param path - absolute path of the profile.
 * @returns one seat per organization.
 */
export async function loadProfile(path: string): Promise<Seat[]> {
  const info = await lstat(path)
  if (!info.isFile() || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0) throw new UaipError('denied')
  const found = profile.parse(JSON.parse(await readFile(path, 'utf8')))
  return found.seats.map(seat => new Seat(found.gateway, found.public_key, seat.name, seat.token))
}
