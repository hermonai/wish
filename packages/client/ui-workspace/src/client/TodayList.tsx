import clsx from 'clsx'
import { WingMark } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { WingMarkState } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { workspaceDisplayTitle } from '@deepseek-ai/dsh-api-workspace-controller/default-workspace'
import { deriveToday, type SessionNode } from './tree.ts'
import css from './TodayList.module.css'

/** Business face of the start page's work list. */
export interface TodayListInjected {
  /** Open a Session in the main view. */
  readonly open: (sessionId: SessionId) => void
}

/** Full props of the start page's work list. */
export type TodayListProps =
  PropsRuntime<'conversation.hero.today'> & InjectFace<TodayListInjected> & PropsLocale<'workspace'>

interface RowPresentation {
  readonly mark: WingMarkState
  readonly status: string
  readonly action: string
}

function presentation(node: SessionNode, t: TodayListProps['t']): RowPresentation {
  if (node.pendingInteraction !== undefined) {
    return { mark: 'warning', status: t(`today.${node.pendingInteraction}`), action: t('today.decide') }
  }
  if (node.running || node.runningSubagentCount > 0) {
    return { mark: 'ongoing', status: t('today.working'), action: t('today.follow') }
  }
  if (node.failed) return { mark: 'error', status: t('today.failed'), action: t('today.open') }
  return node.completed
    ? { mark: 'done', status: t('today.unread'), action: t('today.open') }
    : { mark: 'idle', status: t('today.ended'), action: t('today.open') }
}

function clock(time: number): string {
  const at = new Date(time)
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
}

/**
 * List the work of the day below the start page's composer, what waits for the user first.
 * @param props - Session and Workspace hooks, the open action, and the locale seat.
 * @returns the list, or nothing while there is no work to show.
 */
export function TodayList({ useSessions, useSessionStatus, useWorkspaces, open, t }: TodayListProps) {
  const list = useSessions(snapshot => snapshot)
  const statuses = useSessionStatus(snapshot => snapshot)
  const workspaces = useWorkspaces(snapshot => snapshot)
  const now = Date.now()
  const rows = deriveToday(list, workspaces.archivedSessionIds, statuses, now)
  if (rows.length === 0) return null
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  return (
    <section className={css.root} aria-label={t('today.title')} data-today="">
      <h2 className={css.title}>{t('today.title')}</h2>
      <ul className={css.list}>
        {rows.map((node) => {
          const { mark, status, action } = presentation(node, t)
          const workspace = workspaces.items.find(item => item.sessionIds.includes(node.id))?.title
          return (
            <li key={node.id}>
              <button
                type="button"
                className={clsx(css.row, mark === 'warning' && css.need)}
                data-today-state={mark}
                onClick={() => { open(node.id) }}
              >
                <WingMark state={mark} size={28} />
                <span className={css.text}>
                  <span className={css.name}>{node.title || t('session.untitled')}</span>
                  <span className={css.status}>{status}</span>
                </span>
                {workspace !== undefined && (
                  <span className={css.place}>{workspaceDisplayTitle(workspace, t('workspace.defaultName'))}</span>
                )}
                {node.updatedAt >= midnight && <time className={css.time}>{clock(node.updatedAt)}</time>}
                <span className={css.action}>{action}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
