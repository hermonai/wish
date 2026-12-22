/** The Agents page: ecosystems and missions beside the agent or the mission in focus. */
import { useCallback, useId, useMemo, useState } from 'react'
import type { ChangeEvent, SyntheticEvent } from 'react'
import clsx from 'clsx'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { Board, MissionRow, MissionWorkspace } from '../types.ts'
import { AgentsMark } from './AgentsIcon.tsx'
import { clock, stateTone } from './face.ts'
import type { AgentActions, AgentsPageInjected, T } from './face.ts'
import { MissionPanel } from './MissionPanel.tsx'
import css from './AgentsPage.module.css'

/** Props of the Agents page in the `main` slot. */
export type AgentsPageProps = PropsRuntime<'main'> & InjectFace<AgentsPageInjected> & PropsLocale<'uaip.page'>

/** The longest message one mission carries. */
const MESSAGE_LIMIT = 500

/** Ecosystem identifiers are names, written as their owners write them. */
function titleOf(workspace: MissionWorkspace): string {
  return workspace.agent?.name ?? workspace.ecosystem.toUpperCase()
}

function WorkspaceRow({ workspace, waiting, selected, onSelect, t }: {
  readonly workspace: MissionWorkspace
  readonly waiting: number
  readonly selected: boolean
  readonly onSelect: (ecosystem: string) => void
  readonly t: T
}) {
  const select = useCallback(() => { onSelect(workspace.ecosystem) }, [onSelect, workspace.ecosystem])
  return (
    <li>
      <button type="button" className={clsx(css.row, selected && css.selected)} aria-current={selected ? 'true' : undefined} onClick={select}>
        <span className={css.rowTitle}>{titleOf(workspace)}</span>
        <span className={css.rowMeta}>{workspace.error === null ? workspace.agent?.industry : t('workspace.unavailable')}</span>
        {waiting > 0 && <span className={css.badge} title={t('list.waiting', { count: waiting })}>{waiting}</span>}
      </button>
    </li>
  )
}

function MissionButton({ mission, title, selected, onSelect, t }: {
  readonly mission: MissionRow
  readonly title: string
  readonly selected: boolean
  readonly onSelect: (mission: MissionRow) => void
  readonly t: T
}) {
  const select = useCallback(() => { onSelect(mission) }, [onSelect, mission])
  return (
    <li>
      <button type="button" className={clsx(css.row, selected && css.selected)} aria-current={selected ? 'true' : undefined} onClick={select}>
        <span className={css.rowTitle}>{title}</span>
        <Tag tone={stateTone(mission.state)}>{t(`state.${mission.state}`)}</Tag>
      </button>
    </li>
  )
}

function AgentCard({ workspace, actions, onStarted, t }: {
  readonly workspace: MissionWorkspace
  readonly actions: AgentActions
  readonly onStarted: (missionId: string) => void
  readonly t: T
}) {
  const field = useId()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const type = useCallback((event: ChangeEvent<HTMLTextAreaElement>) => { setMessage(event.target.value) }, [])
  const submit = useCallback((event: SyntheticEvent) => {
    event.preventDefault()
    setBusy(true)
    void (async () => {
      const outcome = await actions.start({ ecosystem: workspace.ecosystem, message: message.trim() })
      setBusy(false)
      setFailed(outcome.ok ? null : outcome.message)
      if (!outcome.ok) return
      setMessage('')
      onStarted(outcome.value)
    })()
  }, [actions, message, onStarted, workspace.ecosystem])
  const { agent } = workspace
  if (agent === null) return <p className={css.muted}>{workspace.error === null ? t('agent.none') : t(`error.${workspace.error}`)}</p>
  return (
    <section className={css.stack}>
      <header className={css.head}>
        <h2>{agent.name}</h2>
        <Tag tone="outline">{agent.version}</Tag>
        {agent.qualification === 'synthetic' && <Tag tone="neutral">{t('agent.synthetic')}</Tag>}
      </header>
      <p className={css.lead}>{agent.instructions}</p>
      {!workspace.can.includes('start') && (
        <p className={css.card}>{workspace.can.includes('approve') ? t('role.reviewer') : t('role.reader')}</p>
      )}
      {workspace.can.includes('start') && agent.carried && <p className={css.card}>{t('ask.product')}</p>}
      {workspace.can.includes('start') && !agent.carried && (
        <form className={css.ask} onSubmit={submit}>
          <label htmlFor={field}>{t('ask.label')}</label>
          <textarea id={field} rows={3} maxLength={MESSAGE_LIMIT} value={message} placeholder={t('ask.placeholder')} onChange={type} />
          <p className={css.muted}>{t('ask.hint')}</p>
          {failed !== null && <p className={css.error} role="alert">{failed}</p>}
          <div className={css.actions}>
            <Button type="submit" variant="primary" disabled={busy || message.trim() === ''}>{t('ask.start')}</Button>
          </div>
        </form>
      )}
      <dl className={css.facts}>
        <dt>{t('agent.steps')}</dt>
        <dd><ol>{agent.workflow.map(step => <li key={step}>{step}</li>)}</ol></dd>
        <dt>{t('agent.knowledge')}</dt>
        <dd>{agent.knowledge.map(({ id, version }) => <code key={id}>{id} {version}</code>)}</dd>
      </dl>
    </section>
  )
}

function Unconnected({ board, t }: { readonly board: Board; readonly t: T }) {
  return (
    <div className={css.empty}>
      <AgentsMark size={44} />
      <h2>{t(board.connection === 'unset' ? 'connect.title' : 'offline.title')}</h2>
      <p>{t(board.connection === 'unset' ? 'connect.body' : 'offline.body')}</p>
    </div>
  )
}

/**
 * Render the ecosystems, their missions, and whichever is in focus.
 * @param props - the followed board, the mission sources, the actions, and copy.
 * @returns the page.
 */
export function AgentsPage(props: AgentsPageProps) {
  const { useBoard, missionOf, actions, t } = props
  const board = useBoard(followed => followed.value)
  const lost = useBoard(followed => followed.lost)
  const [ecosystem, setEcosystem] = useState<string | null>(null)
  const [missionId, setMissionId] = useState<string | null>(null)
  const choose = useCallback((next: string) => {
    setEcosystem(next)
    setMissionId(null)
  }, [])
  const openMission = useCallback((mission: MissionRow) => {
    setEcosystem(mission.ecosystem)
    setMissionId(mission.id)
  }, [])
  const workspace = board?.workspaces.find(candidate => candidate.ecosystem === ecosystem) ?? board?.workspaces[0]
  const current = workspace?.ecosystem
  const missions = useMemo(() => board?.missions.filter(mission => mission.ecosystem === current) ?? [], [board, current])
  const source = useMemo(
    () => current === undefined || missionId === null ? undefined : missionOf(current, missionId),
    [current, missionId, missionOf],
  )
  if (board === undefined) return <div className={css.page}><p className={css.loading}>{t(lost ? 'offline.title' : 'page.loading')}</p></div>
  if (board.connection !== 'ready' || workspace === undefined) return <div className={css.page}><Unconnected board={board} t={t} /></div>
  const waiting = (name: string): number =>
    board.missions.filter(mission => mission.ecosystem === name && mission.state === 'awaiting_approval').length
  const decisions = board.workspaces.filter(entry => entry.can.includes('approve')).flatMap(entry =>
    board.missions.filter(mission => mission.ecosystem === entry.ecosystem && mission.state === 'awaiting_approval')
      .map(mission => ({ mission, title: `${titleOf(entry)} · ${clock(mission.created)}` })))
  return (
    <div className={css.page}>
      <aside className={css.rail}>
        <h1>{t('page.title')}</h1>
        <p className={css.muted}>{t('page.subtitle')}</p>
        {decisions.length > 0 && <h2>{t('list.decide')}</h2>}
        {decisions.length > 0 && (
          <ul className={css.list} aria-label={t('list.decide')}>
            {decisions.map(({ mission, title }) => (
              <MissionButton key={mission.id} mission={mission} title={title}
                selected={mission.id === missionId} onSelect={openMission} t={t} />
            ))}
          </ul>
        )}
        <ul className={css.list} aria-label={t('list.workspaces')}>
          {board.workspaces.map(entry => (
            <WorkspaceRow key={entry.ecosystem} workspace={entry} waiting={waiting(entry.ecosystem)}
              selected={entry.ecosystem === current && missionId === null} onSelect={choose} t={t} />
          ))}
        </ul>
        <h2>{t('list.missions', { name: titleOf(workspace) })}</h2>
        {missions.length === 0 && <p className={css.muted}>{t('list.empty')}</p>}
        <ul className={css.list} aria-label={t('list.missions', { name: titleOf(workspace) })}>
          {missions.map(mission => (
            <MissionButton key={mission.id} mission={mission} title={clock(mission.created)}
              selected={mission.id === missionId} onSelect={openMission} t={t} />
          ))}
        </ul>
      </aside>
      <main className={css.content}>
        {lost && <p className={css.banner} role="status">{t('page.lost')}</p>}
        {source === undefined
          ? <AgentCard key={workspace.ecosystem} workspace={workspace} actions={actions} onStarted={setMissionId} t={t} />
          : <MissionPanel key={missionId} source={source} can={workspace.can} actions={actions} t={t} />}
      </main>
    </div>
  )
}
