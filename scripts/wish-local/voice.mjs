/** Local recording provider for the existing Cordis composer. */
import { provider } from './recognizer.mjs'

export const name = 'wish-local-dictation'
export const inject = ['speechToText']

/**
 * Register one recognizer. Cordis aborts pending calls and joins them on removal.
 * @param {object} ctx Host with the speech service.
 */
export function apply(ctx) {
  ctx.effect(() => ctx.speechToText.register(provider))
}
