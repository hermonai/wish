/** Wire types of the Agents page Remote. No credential ever appears here. */
import type {} from '@deepseek-ai/dsh-typert-protocol'

/** States of a UAIP 1 mission. */
export type MissionState =
  | 'awaiting_approval' | 'approved' | 'running' | 'completed'
  | 'suspended' | 'rejected' | 'cancelled' | 'expired' | 'stale'

/** Operations one identity may ask for. MAPLE decides each request again. */
export type Ability = 'start' | 'approve' | 'cancel' | 'note' | 'execute' | 'publish'

/** Why the platform could not serve a request. */
export type UaipErrorCode = 'denied' | 'invalid' | 'not_found' | 'unavailable' | 'uncertain' | 'untrusted'

/** An industry agent as its ecosystem released it. */
export interface MissionAgent {
  readonly id: string
  readonly name: string
  readonly industry: string
  readonly version: string
  readonly instructions: string
  readonly skills: readonly string[]
  readonly workflow: readonly string[]
  readonly knowledge: readonly { readonly id: string; readonly version: string }[]
  readonly qualification: string
  /** It checks data that a product sends, so a person cannot start it with words alone. */
  readonly carried: boolean
}

/** One identity in one organization, and the agent it can reach. */
export interface MissionWorkspace {
  readonly ecosystem: string
  readonly can: readonly Ability[]
  readonly agent: MissionAgent | null
  /** Why this workspace cannot be used now. */
  readonly error: UaipErrorCode | null
}

/** One row of the mission list. */
export interface MissionRow {
  readonly id: string
  readonly ecosystem: string
  readonly state: MissionState
  readonly created: number
}

/** Everything the page's left column shows. */
export interface Board {
  /** `unset` when no profile is configured, `offline` when no workspace answered. */
  readonly connection: 'unset' | 'offline' | 'ready'
  readonly workspaces: readonly MissionWorkspace[]
  readonly missions: readonly MissionRow[]
}

/** One entry of a mission's log. */
export interface MissionEvent {
  readonly id: number
  readonly type: string
  readonly at: number
  readonly surface: string | null
}

/** The scope a person approves, read from the exact approved text after its digest was checked. */
export interface Approval {
  readonly scope: string
  readonly agent: string
  readonly tool: string
  readonly policy: string
  readonly model: string
  readonly version: string
  readonly evidence: readonly { readonly source: string; readonly text: string }[]
}

/** The data a mission carries, read from the exact text the scope covers. Its title and `synthetic` are the requester's words. */
export interface MissionInput {
  readonly title: string
  readonly synthetic: boolean
  readonly subject: { readonly id: string; readonly sha256: string }
  readonly claim: readonly { readonly name: string; readonly value: string }[]
  readonly text: string
}

/** Something a person or surface attached. The signature shows who said it, not that it is true. */
export interface Note {
  readonly kind: 'message' | 'observation'
  readonly surface: string
  readonly text: string
  readonly at: number
}

/** A receipt whose signatures, scope and separation of people were checked on this Host. */
export interface Receipt {
  readonly finding: readonly { readonly name: string; readonly value: string }[]
  readonly completed: number
  readonly attempts: number
  readonly tokens: number
  readonly digest: string
}

/** One mission as the page shows it. */
export interface MissionView {
  readonly id: string
  readonly ecosystem: string
  readonly state: MissionState
  readonly objective: string | null
  readonly created: number
  readonly deadline: number | null
  readonly reason: string | null
  readonly events: readonly MissionEvent[]
  readonly notes: readonly Note[]
  /** Present while the scope can be read; `null` for a stale mission. */
  readonly approval: Approval | null
  /** Present when the mission carries a product's own data. `untrusted` when it is not the data the scope covers. */
  readonly input: MissionInput | 'untrusted' | null
  /** Present once completed. `untrusted` when any check failed: its content is then withheld. */
  readonly receipt: Receipt | 'untrusted' | null
  /** The live connection dropped; this is the last known state. */
  readonly offline: boolean
}

/** A person's request to an agent. */
export interface StartRequest {
  readonly ecosystem: string
  readonly message: string
}

/** A person's decision about the exact scope the page showed. */
export interface DecideRequest {
  readonly ecosystem: string
  readonly missionId: string
  readonly scope: string
  readonly decision: 'approve' | 'reject'
}

/** A person's request to stop a mission. */
export interface CancelRequest {
  readonly ecosystem: string
  readonly missionId: string
  readonly scope: string
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The platform refused or could not confirm the request; `reason` is the UAIP error code. */
    'uaip/failed': { readonly reason: UaipErrorCode }
  }
}
