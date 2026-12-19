/** Presentation mappings of mission records. */
import type { StateDotState, TagTone } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CandidateStatus, CheckStatus, Eligibility, MissionActor, MissionStatus } from '../types.ts'
import type { T } from './face.ts'

/**
 * Tag tone of a mission status.
 * @param status - the status.
 * @returns the tone.
 */
export function statusTone(status: MissionStatus): TagTone {
  switch (status) {
    case 'completed': return 'success'
    case 'failed': return 'danger'
    case 'waiting-for-input':
    case 'waiting-for-approval':
    case 'blocked':
    case 'review-required': return 'warning'
    case 'running':
    case 'verifying': return 'info'
    case 'draft':
    case 'planning':
    case 'ready': return 'outline'
    case 'cancelled':
    case 'archived': return 'quiet'
  }
}

/**
 * State dot of a candidate status.
 * @param status - the status.
 * @returns the dot state.
 */
export function candidateDot(status: CandidateStatus): StateDotState {
  switch (status) {
    case 'running':
    case 'creating': return 'ongoing'
    case 'waiting': return 'warning'
    case 'failed': return 'error'
    case 'selected':
    case 'idle': return 'done'
    case 'ready':
    case 'cancelled':
    case 'rejected':
    case 'cleaned': return 'idle'
  }
}

/**
 * Tag tone of an eligibility verdict.
 * @param eligibility - the verdict.
 * @returns the tone.
 */
export function eligibilityTone(eligibility: Eligibility): TagTone {
  switch (eligibility) {
    case 'eligible': return 'success'
    case 'ineligible': return 'danger'
    case 'inconclusive': return 'warning'
    case 'incomplete': return 'neutral'
  }
}

/**
 * Tag tone of a check result.
 * @param status - the result.
 * @returns the tone.
 */
export function checkTone(status: CheckStatus): TagTone {
  switch (status) {
    case 'passed': return 'success'
    case 'failed': return 'danger'
    case 'blocked':
    case 'inconclusive': return 'warning'
    case 'skipped':
    case 'not-run': return 'quiet'
  }
}

/**
 * Who acted, in the page's words.
 * @param actor - the actor.
 * @param t - translate function.
 * @returns the name.
 */
export function actorName(actor: MissionActor, t: T): string {
  switch (actor.kind) {
    case 'human': return t('actor.human')
    case 'agent': return t('actor.agent', { id: actor.id })
    case 'system': return t('actor.system')
  }
}

/**
 * The first characters of a commit or tree id.
 * @param id - full id.
 * @returns its short form.
 */
export function shortId(id: string | null): string {
  return id === null ? '—' : id.slice(0, 8)
}

/**
 * A stored ISO time in the reader's locale.
 * @param iso - ISO 8601 time.
 * @returns date and time text.
 */
export function timeOf(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
}

/**
 * A metric value with at most four fractional digits and grouped thousands.
 * @param value - the value.
 * @returns compact text.
 */
export function metricText(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 4 })
}
