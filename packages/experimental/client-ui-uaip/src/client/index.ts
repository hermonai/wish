/** Browser entry of the Agents page: mounts its Remote, then the sidebar entry and the `main` panel. */
import type { Context } from '@deepseek-ai/cordis'
import remote from '@deepseek-ai/dsh-client-ui-uaip/remote'
import type {} from '@deepseek-ai/dsh-client-ui-uaip/remote'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { RemoteResult, TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import type { MissionView } from '../types.ts'
import { AgentsIcon } from './AgentsIcon.tsx'
import { AgentsPage } from './AgentsPage.tsx'
import type { AgentActions, AgentsPageInjected, Outcome } from './face.ts'
import { de, en, es, fr, ja, NS, pt, ru, zh } from './locales.ts'
import { live } from './source.ts'
import type { Live } from './source.ts'

export type { AgentsPageKey } from './locales.ts'
export type { AgentActions, AgentsPageInjected, Outcome } from './face.ts'

const PANEL_ID = 'agents-uaip' as MainPanelId

/** Services the page needs once its Remote is mounted. */
export const inject = ['remote', 'slots', 'locale']

function registerUi(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'uaip-page: dictionaries')
  const t = ctx.locale.bind(NS)
  const panel = ctx.remote.uaipPanel
  const onReset = (listener: () => void): (() => void) => ctx.on('connection/reset', listener)
  const board = live(signal => panel.follow(signal), onReset)
  const missions = new Map<string, HostObservable<Live<MissionView>>>()
  const missionOf = (ecosystem: string, missionId: string): HostObservable<Live<MissionView>> => {
    const key = `${ecosystem}/${missionId}`
    const known = missions.get(key) ?? live(signal => panel.watch(ecosystem, missionId, signal), onReset)
    missions.set(key, known)
    return known
  }
  const outcome = async <V>(call: () => Promise<RemoteResult<V>>): Promise<Outcome<V>> => {
    try {
      const result = await call()
      if (result.ok) return { ok: true, value: result.value }
      return { ok: false, message: t(result.error.code === 'uaip/failed' ? `error.${result.error.details.reason}` : 'error.uncertain') }
    } catch (error) {
      void error // A rejected call leaves the outcome unknown, and the page says so.
      return { ok: false, message: t('error.uncertain') }
    }
  }
  const actions: AgentActions = {
    start: request => outcome(() => panel.start(request)),
    decide: request => outcome(() => panel.decide(request)),
    cancel: request => outcome(() => panel.cancel(request)),
  }
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: (): AgentsPageInjected => ({ hooks: { board }, missionOf, actions }),
  }, AgentsPage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 4,
    locale: NS,
    label: () => t('panel'),
  }, AgentsIcon))
}

/**
 * Mount the page's Remote, then the page; the page is withdrawn before the Remote.
 * @param ctx - browser plugin context.
 * @returns the disposer that removes both.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const contribution: TypertRemoteContribution = remote
  const unmount = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(['remote.uaipPanel', ...inject.slice(1)], registerUi)
  const dispose = async (): Promise<void> => {
    await ui.dispose()
    await unmount()
  }
  try {
    await ui
  } catch (error) {
    await dispose()
    throw error
  }
  return dispose
}
