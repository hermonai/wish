/** Wire types of the Missions page Remote. */
import type { MissionErrorCode } from '@deepseek-ai/dsh-mission'
import type { MissionId, MissionStatus } from '@deepseek-ai/dsh-mission/types'
import type {} from '@deepseek-ai/dsh-typert-protocol'

export type * from '@deepseek-ai/dsh-mission/types'

/** A requested mission status change. */
export interface MissionTransitionRequest {
  readonly missionId: MissionId
  readonly to: MissionStatus
  readonly reason: string
  /** The revision the page showed; a newer stored revision refuses the change. */
  readonly expectedRevision: number | null
  /** Written reason to complete without an eligible selection. */
  readonly exception: string | null
}

/** The selected candidate committed to its branch, ready for a person to merge. */
export interface IntegrationPlan {
  readonly branch: string
  readonly commit: string
  /** The command a person runs in the repository; Wish never runs it. */
  readonly command: string
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The mission service refused or could not complete the action; `reason` is its error code. */
    'mission/failed': { readonly reason: MissionErrorCode }
  }
}
