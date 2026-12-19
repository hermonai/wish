/** Machine-routable mission failures. @module @deepseek-ai/dsh-mission/error */

import { HarnessError } from '@deepseek-ai/dsh-error'

/**
 * Every {@link MissionError} code:
 * - `MISSION_INVALID_ARGUMENT` — a request field violates its documented constraint; correct it and retry.
 * - `MISSION_NOT_FOUND` — no stored mission, candidate, annotation, or attention item has that id.
 * - `MISSION_CONFLICT` — the record changed since the caller read it (stale `expectedRevision`), or the
 *   candidate checkout contains changes the mission did not record; reread and decide again.
 * - `MISSION_TRANSITION_REFUSED` — the status change or selection violates the lifecycle or authority rules;
 *   the message names the rule.
 * - `MISSION_BUDGET_EXCEEDED` — the mission already holds its maximum candidates or running agents.
 * - `MISSION_COMMAND_FAILED` — a Git or check command exited unsuccessfully; the message quotes its stderr.
 * - `MISSION_TIMEOUT` — a Git command exceeded its deadline; inspect the repository before retrying.
 * - `MISSION_UNAVAILABLE` — a service the operation needs is not loaded, such as the Session controller for a
 *   Session candidate, or the mission service is stopping.
 */
export const MISSION_ERROR_CODES = [
  'MISSION_INVALID_ARGUMENT',
  'MISSION_NOT_FOUND',
  'MISSION_CONFLICT',
  'MISSION_TRANSITION_REFUSED',
  'MISSION_BUDGET_EXCEEDED',
  'MISSION_COMMAND_FAILED',
  'MISSION_TIMEOUT',
  'MISSION_UNAVAILABLE',
] as const

/** One code from {@link MISSION_ERROR_CODES}. */
export type MissionErrorCode = typeof MISSION_ERROR_CODES[number]

/** Mission failure carrying a stable {@link MissionErrorCode}. */
export class MissionError extends HarnessError {
  override readonly code: MissionErrorCode

  /**
   * @param message - names the operation and the safe next step.
   * @param code - failure class.
   * @param options - standard `cause` chaining.
   */
  constructor(message: string, code: MissionErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'MissionError'
    this.code = code
  }
}
