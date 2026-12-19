/**
 * Browser entry of the Missions page: mounts the page's Remote, then the
 * sidebar entry and the `main` panel that read and act through it.
 */
import type { Context } from '@deepseek-ai/cordis'
import remote from '@deepseek-ai/dsh-client-ui-mission/remote'
import type {} from '@deepseek-ai/dsh-client-ui-mission/remote'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '../types.ts'
import type { RemoteResult, TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { MissionDetail, MissionId } from '../types.ts'
import type { MissionActions, MissionPageInjected, Outcome } from './face.ts'
import { de, en, es, fr, ja, NS, pt, ru, zh } from './locales.ts'
import { MissionsIcon } from './MissionsIcon.tsx'
import { MissionsPage } from './MissionsPage.tsx'
import { followStream, type FollowedSource } from './source.ts'

export type { MissionPageKey } from './locales.ts'
export type { MissionActions, MissionPageInjected, Outcome } from './face.ts'

const PANEL_ID = 'missions' as MainPanelId

/** Services the page needs once its Remote is mounted. */
export const inject = ['remote', 'slots', 'locale']

function registerUi(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'mission-page: dictionaries')
  const t = ctx.locale.bind(NS)
  const onReset = (listener: () => void): (() => void) => ctx.on('connection/reset', listener)
  const board = followStream(signal => ctx.remote.missionPanel.follow(signal), onReset)
  const details = new Map<MissionId, FollowedSource<MissionDetail | null>>()
  ctx.effect(() => () => {
    board.close()
    for (const source of details.values()) source.close()
    details.clear()
  }, 'mission-page: Host streams')
  const outcome = async <V>(call: () => Promise<RemoteResult<V>>): Promise<Outcome<V>> => {
    try {
      const result = await call()
      if (result.ok) return { ok: true, value: result.value }
      return { ok: false, message: result.error.code === 'mission/failed' ? t('error.prefix', { message: result.error.message }) : t('error.unknown') }
    } catch (error) {
      void error // A rejected call leaves the outcome unknown; the person sees the same retry advice.
      return { ok: false, message: t('error.unknown') }
    }
  }
  const panel = ctx.remote.missionPanel
  const actions: MissionActions = {
    create: request => outcome(() => panel.create(request)),
    transition: request => outcome(() => panel.transition(request)),
    addCandidate: request => outcome(() => panel.addCandidate(request)),
    start: candidateId => outcome(() => panel.start(candidateId)),
    cancel: candidateId => outcome(() => panel.cancel(candidateId)),
    verify: (missionId, candidateIds) => outcome(() => panel.verify(missionId, candidateIds)),
    fileDiff: (candidateId, path) => outcome(() => panel.fileDiff(candidateId, path)),
    annotate: request => outcome(() => panel.annotate(request)),
    settleAnnotation: (annotationId, change) => outcome(() => panel.settleAnnotation(annotationId, change)),
    submitReview: candidateId => outcome(() => panel.submitReview(candidateId)),
    select: (missionId, candidateId, exception) => outcome(() => panel.select(missionId, candidateId, exception)),
    reject: (candidateId, reason) => outcome(() => panel.reject(candidateId, reason)),
    answer: (attentionId, optionId) => outcome(() => panel.answer(attentionId, optionId)),
    cleanup: (candidateId, preserveUnrecorded) => outcome(() => panel.cleanup(candidateId, preserveUnrecorded)),
    prepareIntegration: missionId => outcome(() => panel.prepareIntegration(missionId)),
  }
  const detailOf = (missionId: MissionId): FollowedSource<MissionDetail | null>['observable'] => {
    let source = details.get(missionId)
    if (source === undefined) {
      source = followStream(signal => panel.watch(missionId, signal), onReset)
      details.set(missionId, source)
    }
    return source.observable
  }
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: (): MissionPageInjected => ({ hooks: { board: board.observable }, detailOf, actions }),
  }, MissionsPage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 5,
    locale: NS,
    label: () => t('panel'),
  }, MissionsIcon))
}

/**
 * Mount the Missions Remote, then the page; the page is withdrawn before the Remote.
 * @param ctx - browser plugin context.
 * @returns the disposer that removes both.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const contribution: TypertRemoteContribution = remote
  const unmountRemote = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(['remote.missionPanel', ...inject.slice(1)], registerUi)
  try {
    await ui
  } catch (error) {
    await ui.dispose()
    await unmountRemote()
    throw error
  }
  return async () => {
    await ui.dispose()
    await unmountRemote()
  }
}
