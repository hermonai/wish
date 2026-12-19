/** One mission: its header, actions, and the candidates, compare, review, Inbox, and timeline views. */
import { useCallback, useState, useSyncExternalStore } from 'react'
import { Button, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { CandidateId, IntegrationPlan, MissionDetail, MissionStatus } from '../types.ts'
import { CandidatesView } from './CandidatesView.tsx'
import { CompareView } from './CompareView.tsx'
import type { MissionActions, Outcome, T } from './face.ts'
import { shortId, statusTone } from './format.ts'
import { InboxList } from './InboxList.tsx'
import { ReviewView } from './ReviewView.tsx'
import type { Followed } from './source.ts'
import { TimelineView } from './TimelineView.tsx'
import css from './MissionsPage.module.css'

/** The views of one mission. */
type Tab = 'candidates' | 'compare' | 'review' | 'inbox' | 'timeline'

const CLOSED: readonly MissionStatus[] = ['completed', 'failed', 'cancelled', 'archived']

/**
 * Render one mission.
 * @param props - the mission's followed detail, actions, and copy.
 * @returns the detail view.
 */
export function MissionDetailView({ source, actions, t }: {
  readonly source: HostObservable<Followed<MissionDetail | null>>
  readonly actions: MissionActions
  readonly t: T
}) {
  const subscribe = useCallback((listener: () => void) => source.subscribe(listener), [source])
  const snapshot = useCallback(() => source.getSnapshot(), [source])
  const followed = useSyncExternalStore(subscribe, snapshot)
  const [tab, setTab] = useState<Tab>('candidates')
  const [reviewing, setReviewing] = useState<CandidateId | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [integration, setIntegration] = useState<IntegrationPlan | null>(null)
  const detail = followed.value
  const review = useCallback((candidateId: CandidateId) => {
    setReviewing(candidateId)
    setTab('review')
  }, [])
  const perform = useCallback(async <V,>(action: () => Promise<Outcome<V>>) => {
    setBusy(true)
    setMessage(null)
    const outcome = await action()
    setBusy(false)
    if (!outcome.ok) setMessage(outcome.message)
    return outcome
  }, [])
  const mission = detail?.mission
  const verifyAll = useCallback(() => {
    if (mission !== undefined) void perform(() => actions.verify(mission.id, null))
  }, [actions, mission, perform])
  const move = useCallback((to: MissionStatus) => {
    if (mission === undefined) return
    void perform(() => actions.transition({ missionId: mission.id, to, reason: '', expectedRevision: mission.revision, exception: null }))
  }, [actions, mission, perform])
  const complete = useCallback(() => { move('completed') }, [move])
  const cancelMission = useCallback(() => { move('cancelled') }, [move])
  const archive = useCallback(() => { move('archived') }, [move])
  const integrate = useCallback(() => {
    if (mission === undefined) return
    void perform(() => actions.prepareIntegration(mission.id)).then((outcome) => { if (outcome.ok) setIntegration(outcome.value) })
  }, [actions, mission, perform])
  if (detail === null) return null
  if (detail === undefined || mission === undefined) return <p className={css.muted}>{t('page.loading')}</p>
  const closed = CLOSED.includes(mission.status)
  const verifying = mission.status === 'verifying'
  const openItems = detail.attention.filter(item => item.status === 'open')
  return (
    <article className={css.detail}>
      <header className={css.detailHeader}>
        <div className={css.detailTitle}>
          <h2>{mission.title}</h2>
          <Tag tone={statusTone(mission.status)}>{t(`status.${mission.status}`)}</Tag>
        </div>
        <div className={css.detailActions}>
          {!closed && <Button variant="primary" size="sm" disabled={busy || verifying} onClick={verifyAll}>{verifying ? t('detail.verifying') : t('detail.verifyAll')}</Button>}
          {mission.selectedCandidateId !== null && !closed && <Button variant="outline" size="sm" disabled={busy} onClick={integrate}>{t('detail.integrate')}</Button>}
          {mission.status === 'review-required' && <Button variant="outline" size="sm" disabled={busy} onClick={complete}>{t('detail.complete')}</Button>}
          {!closed && <Button variant="ghost" size="sm" disabled={busy} onClick={cancelMission}>{t('detail.cancelMission')}</Button>}
          {closed && mission.status !== 'archived' && <Button variant="ghost" size="sm" disabled={busy} onClick={archive}>{t('detail.archive')}</Button>}
        </div>
      </header>
      <section className={css.objective}>
        <h3>{t('detail.objective')}</h3>
        <p>{mission.objective}</p>
        <p className={css.facts}>
          <span className={css.mono}>{mission.repositoryRoot}</span>
          <span className={css.mono}>{t('detail.base', { commit: shortId(mission.baseCommit) })}</span>
          <span className={css.mono}>{t('detail.revision', { revision: mission.revision })}</span>
        </p>
      </section>
      {message !== null && <p className={css.error} role="alert">{message}</p>}
      {integration !== null && (
        <div className={css.integration} role="status">
          <p>{t('detail.integrated', { commit: shortId(integration.commit), branch: integration.branch })}</p>
          <code className={css.mono}>{integration.command}</code>
        </div>
      )}
      <SegmentedTabs<Tab>
        className={css.tabs}
        label={t('detail.tabs')}
        value={tab}
        onChange={setTab}
        items={[
          { value: 'candidates', label: t('tab.candidates'), id: 'mission-tab-candidates', panelId: 'mission-panel' },
          { value: 'compare', label: t('tab.compare'), id: 'mission-tab-compare', panelId: 'mission-panel' },
          { value: 'review', label: t('tab.review'), id: 'mission-tab-review', panelId: 'mission-panel' },
          { value: 'inbox', label: `${t('tab.inbox')} ${openItems.length > 0 ? openItems.length : ''}`.trim(), id: 'mission-tab-inbox', panelId: 'mission-panel' },
          { value: 'timeline', label: t('tab.timeline'), id: 'mission-tab-timeline', panelId: 'mission-panel' },
        ]}
      />
      <div id="mission-panel" role="tabpanel" aria-labelledby={`mission-tab-${tab}`} className={css.panel}>
        {tab === 'candidates' && <CandidatesView detail={detail} actions={actions} t={t} closed={closed} onReview={review} />}
        {tab === 'compare' && <CompareView detail={detail} actions={actions} t={t} closed={closed} />}
        {tab === 'review' && <ReviewView detail={detail} actions={actions} t={t} initial={reviewing} />}
        {tab === 'inbox' && <InboxList items={openItems} actions={actions} t={t} />}
        {tab === 'timeline' && <TimelineView detail={detail} t={t} />}
      </div>
    </article>
  )
}
