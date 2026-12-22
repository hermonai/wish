/** What the Agents page receives from its plugin. */
import type { HostObservable, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { TagTone } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { Board, CancelRequest, DecideRequest, MissionState, MissionView, StartRequest } from '../types.ts'
import type { AgentsPageKey } from './locales.ts'
import type { Live } from './source.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Agents page copy. */
    'uaip.page': AgentsPageKey
  }
}

/** Translate function of the page's namespace. */
export type T = PropsLocale<'uaip.page'>['t']

/** Result of one action: its value, or a localized message for the person. */
export type Outcome<V> = { readonly ok: true; readonly value: V } | { readonly ok: false; readonly message: string }

/** Every request a person can make here. */
export interface AgentActions {
  readonly start: (request: StartRequest) => Promise<Outcome<string>>
  readonly decide: (request: DecideRequest) => Promise<Outcome<void>>
  readonly cancel: (request: CancelRequest) => Promise<Outcome<void>>
}

/** Injected face of the Agents page. */
export interface AgentsPageInjected {
  readonly hooks: { readonly board: HostObservable<Live<Board>> }
  /**
   * One mission followed live; the same mission always yields the same source.
   * @param ecosystem - the workspace it belongs to.
   * @param missionId - the mission.
   * @returns the observable mission.
   */
  readonly missionOf: (ecosystem: string, missionId: string) => HostObservable<Live<MissionView>>
  readonly actions: AgentActions
}

/**
 * Tag tone of a mission state.
 * @param state - the state.
 * @returns the tone.
 */
export function stateTone(state: MissionState): TagTone {
  switch (state) {
    case 'awaiting_approval': return 'warning'
    case 'approved':
    case 'running': return 'info'
    case 'completed': return 'success'
    case 'suspended': return 'danger'
    case 'stale': return 'neutral'
    case 'rejected':
    case 'cancelled':
    case 'expired': return 'quiet'
  }
}

/** Mission log entries this page has words for; anything else is shown by its own name. */
export const KNOWN_EVENTS = [
  'mission.submitted', 'mission.delegated', 'approval.required', 'approval.granted', 'approval.rejected', 'agent.started',
  'evidence.available', 'note.message', 'note.observation', 'mission.completed', 'mission.suspended', 'mission.cancelled',
  'mission.stale',
] as const

/**
 * Name a log entry for a person.
 * @param type - the event type.
 * @param t - translate function.
 * @returns localized words, or the type itself when a newer platform sent it.
 */
export function eventName(type: string, t: T): string {
  const known = KNOWN_EVENTS.find(candidate => candidate === type)
  return known === undefined ? type : t(`event.${known}`)
}

/**
 * Say why a mission stopped.
 * @param reason - MAPLE's own words.
 * @param t - translate function.
 * @returns localized words for the two outcomes of a recalculation, which mean different things; otherwise the reason itself.
 */
export function reasonText(reason: string, t: T): string {
  switch (reason) {
    case 'result differs from claim': return t('reason.differs')
    case 'could not recalculate': return t('reason.failed')
    default: return t('mission.reason', { reason })
  }
}

/**
 * A time in the reader's locale.
 * @param seconds - Unix time in seconds.
 * @returns the time, with the date when it is not today.
 */
export function clock(seconds: number): string {
  const date = new Date(seconds * 1000)
  const today = date.toDateString() === new Date().toDateString()
  return date.toLocaleString(undefined, today ? { timeStyle: 'medium' } : { dateStyle: 'medium', timeStyle: 'short' })
}
