/** The Missions page: the mission list and Inbox beside the selected mission. */
import { useCallback, useState } from 'react'
import clsx from 'clsx'
import { Button, IconGoalOutlineRegular, IconMailUnreadOutlineRegular, IconPlusOutlineRegular, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { MissionBoard, MissionId, MissionSummary } from '../types.ts'
import { CreateMissionDialog } from './CreateMissionDialog.tsx'
import type { MissionPageInjected, T } from './face.ts'
import { InboxList } from './InboxList.tsx'
import { MissionDetailView } from './MissionDetailView.tsx'
import { statusTone } from './format.ts'
import type { Followed } from './source.ts'
import css from './MissionsPage.module.css'

/** Props of the Missions page in the `main` slot. */
export type MissionsPageProps = PropsRuntime<'main'> & InjectFace<MissionPageInjected> & PropsLocale<'mission.page'>

/** What the right column shows. */
type Focus = { readonly kind: 'inbox' } | { readonly kind: 'mission'; readonly missionId: MissionId }

function MissionRow({ mission, selected, onSelect, t }: {
  readonly mission: MissionSummary
  readonly selected: boolean
  readonly onSelect: (missionId: MissionId) => void
  readonly t: T
}) {
  const select = useCallback(() => { onSelect(mission.id) }, [onSelect, mission.id])
  return (
    <li>
      <button type="button" className={clsx(css.missionRow, selected && css.selectedRow)} aria-current={selected ? 'true' : undefined} onClick={select}>
        <span className={css.rowTop}>
          <span className={css.rowTitle}>{mission.title}</span>
          {mission.openAttention > 0 && <span className={css.attentionBadge}>{mission.openAttention}</span>}
        </span>
        <span className={css.rowMeta}>
          <Tag tone={statusTone(mission.status)}>{t(`status.${mission.status}`)}</Tag>
          <span>{t('list.candidates', { count: mission.candidates })}</span>
          {mission.runningAgents > 0 && <span>{t('list.running', { count: mission.runningAgents })}</span>}
        </span>
      </button>
    </li>
  )
}

function EmptyState({ t, onCreate }: { readonly t: T; readonly onCreate: () => void }) {
  return (
    <div className={css.empty}>
      <IconGoalOutlineRegular size={32} className={css.emptyGlyph} />
      <h2>{t('page.empty.title')}</h2>
      <p>{t('page.empty.body')}</p>
      <Button variant="primary" icon={<IconPlusOutlineRegular size={16} />} onClick={onCreate}>{t('page.new')}</Button>
    </div>
  )
}

function boardOf(followed: Followed<MissionBoard>): MissionBoard | undefined {
  return followed.value
}

/**
 * Render the mission list, the Inbox entry, and the focused mission or Inbox.
 * @param props - the followed board, the detail sources, the actions, and copy.
 * @returns the page.
 */
export function MissionsPage(props: MissionsPageProps) {
  const { useBoard, detailOf, actions, t } = props
  const board = useBoard(boardOf)
  const disconnected = useBoard(followed => followed.disconnected)
  const [focus, setFocus] = useState<Focus | null>(null)
  const [creating, setCreating] = useState(false)
  const openCreate = useCallback(() => { setCreating(true) }, [])
  const closeCreate = useCallback(() => { setCreating(false) }, [])
  const selectMission = useCallback((missionId: MissionId) => { setFocus({ kind: 'mission', missionId }) }, [])
  const openInbox = useCallback(() => { setFocus({ kind: 'inbox' }) }, [])
  const created = useCallback((missionId: MissionId) => {
    setCreating(false)
    setFocus({ kind: 'mission', missionId })
  }, [])
  const missions = board?.missions ?? []
  const inbox = board?.inbox ?? []
  const shown: Focus | null = focus ?? (missions[0] === undefined ? null : { kind: 'mission', missionId: missions[0].id })
  return (
    <div className={css.page}>
      <aside className={css.rail}>
        <header className={css.railHeader}>
          <h1>{t('page.title')}</h1>
          <Button variant="outline" size="sm" icon={<IconPlusOutlineRegular size={14} />} onClick={openCreate}>{t('page.new')}</Button>
        </header>
        <p className={css.subtitle}>{t('page.subtitle')}</p>
        <button type="button" className={clsx(css.inboxEntry, shown?.kind === 'inbox' && css.selectedRow)} onClick={openInbox}>
          <IconMailUnreadOutlineRegular size={16} />
          <span>{t('inbox.title')}</span>
          <span className={clsx(css.inboxCount, inbox.length > 0 && css.inboxCountOpen)}>{inbox.length}</span>
        </button>
        {board === undefined
          ? <p className={css.muted}>{t('page.loading')}</p>
          : (
            <ul className={css.missionList} aria-label={t('list.aria')}>
              {missions.map(mission => (
                <MissionRow key={mission.id} mission={mission} t={t} onSelect={selectMission}
                  selected={shown?.kind === 'mission' && shown.missionId === mission.id} />
              ))}
            </ul>
          )}
      </aside>
      <main className={css.content}>
        {disconnected && <p className={css.banner} role="status">{t('page.disconnected')}</p>}
        {board !== undefined && missions.length === 0 && shown?.kind !== 'inbox' && <EmptyState t={t} onCreate={openCreate} />}
        {shown?.kind === 'inbox' && (
          <section className={css.inboxPage}>
            <h2>{t('inbox.title')}</h2>
            <InboxList items={inbox} actions={actions} t={t} missions={missions} onOpenMission={selectMission} />
          </section>
        )}
        {shown?.kind === 'mission' && (
          <MissionDetailView key={shown.missionId} source={detailOf(shown.missionId)} actions={actions} t={t} />
        )}
      </main>
      {creating && <CreateMissionDialog actions={actions} t={t} onClose={closeCreate} onCreated={created} />}
    </div>
  )
}
