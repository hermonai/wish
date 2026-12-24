/** Session panel section that lists what the record shows about the work, and what it leaves open. */
import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-panel/client'
import { StateDot, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { changesSummaryUrl } from '../changes.ts'
import type { DeliverablesInjected } from './Deliverables.tsx'
import type { NS } from './locales.ts'
import { proofGaps, type ProofCheckResult, type ProofData } from './proof-definition.ts'
import { basename } from './turn-deliverables.ts'
import css from './ProofSection.module.css'

/** Business face shared with the turn-tail card, so both read one summary cache. */
export type ProofInjected = Pick<DeliverablesInjected, 'loadChangesSummary' | 'openChangesReview'>
  & { readonly hooks: Pick<DeliverablesInjected['hooks'], 'changesSummary'> }

/** Full props of the section. */
export type ProofSectionProps =
  PropsRuntime<'conversation.session.panel.section'> & InjectFace<ProofInjected> & PropsLocale<typeof NS>

/** Latest Turns whose summaries the section reads. */
const SUMMARY_TURNS = 8
/** Rows a list shows before it only counts the rest. */
const ROW_LIMIT = 6

const NO_FACTS: ProofData = { changes: [], written: [], lastWrite: 0, ranCommand: false, checks: [], decisions: [] }
const NO_SOURCE = { getSnapshot: () => undefined, subscribe: () => () => {} }

const CHECK_DOTS: Record<ProofCheckResult, StateDotState> = {
  running: 'ongoing', passed: 'done', failed: 'error', unread: 'idle',
}

interface ChangedRow {
  readonly path: string
  readonly name: string
  readonly added?: number
  readonly deleted?: number
  /** Review of the latest Turn that changed this file; absent without a recorded summary. */
  readonly review?: { readonly seq: number; readonly turn: number; readonly index: number }
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={css.part}>
      <h4 className={css.title}>{title}</h4>
      {children}
    </div>
  )
}

/**
 * Render the changed files, checks, decisions, and open points of the current Session.
 * @param props - Chat timeline, the change-summary cache, the review opener, and localized copy.
 * @returns the section, or nothing for a conversation without work.
 */
export function ProofSection({
  sessionId, useChat, useChangesSummary, loadChangesSummary, openChangesReview, dismissOverlay, t,
}: ProofSectionProps) {
  const source = useChat((chat) => {
    const turn = chat.timeline.turnOrder.at(-1)
    return turn === undefined ? undefined : chat.timeline.turns.get(turn)?.data.source('proof')
  }) ?? NO_SOURCE
  const data = useSyncExternalStore(source.subscribe, source.getSnapshot) ?? NO_FACTS
  const summaries = useChangesSummary(state => state)
  const recent = useMemo(() => data.changes.slice(-SUMMARY_TURNS), [data.changes])
  useEffect(() => {
    for (const { seq } of recent) void loadChangesSummary(sessionId, seq)
  }, [recent, loadChangesSummary, sessionId])

  const rows = new Map<string, ChangedRow>()
  for (const { seq, turn } of recent) {
    const summary = summaries[changesSummaryUrl(sessionId, seq)]
    if (summary === undefined || typeof summary === 'string') continue
    for (const [index, file] of summary.files.entries()) {
      const earlier = rows.get(file.path)
      rows.set(file.path, {
        path: file.path, name: file.display, review: { seq, turn, index },
        added: file.added + (earlier?.added ?? 0), deleted: file.deleted + (earlier?.deleted ?? 0),
      })
    }
  }
  if (rows.size === 0) for (const path of data.written) rows.set(path, { path, name: basename(path) })
  const files = [...rows.values()]
  if (files.length === 0 && data.checks.length === 0 && data.decisions.length === 0) return null

  const more = (total: number): ReactNode => total > ROW_LIMIT
    && <p className={css.note}>{t('proof.more', { count: String(total - ROW_LIMIT) })}</p>
  return (
    <div className={css.root} data-proof="">
      <Part title={t('proof.files')}>
        {files.length === 0 ? <p className={css.note}>{t('proof.files.none')}</p> : (
          <ul className={css.list}>
            {files.slice(0, ROW_LIMIT).map(({ path, name, added, deleted, review }) => (
              <li key={path} className={css.row} title={path}>
                {review === undefined ? <span className={css.path}>{name}</span> : (
                  <button type="button" className={css.path} aria-label={t('changes.viewDiff', { name })}
                    onClick={() => {
                      dismissOverlay()
                      openChangesReview({ sessionId, seq: review.seq, turn: review.turn }, review.index)
                    }}>{name}</button>
                )}
                {added !== undefined && <span className={css.added}>{t('changes.added', { count: String(added) })}</span>}
                {deleted !== undefined && <span className={css.deleted}>{t('changes.deleted', { count: String(deleted) })}</span>}
              </li>
            ))}
          </ul>
        )}
        {more(files.length)}
      </Part>
      <Part title={t('proof.checks')}>
        {data.checks.length === 0 ? <p className={css.note}>{t('proof.checks.none')}</p> : (
          <ul className={css.list}>
            {data.checks.slice(-ROW_LIMIT).map(check => (
              <li key={check.callId} className={css.row} data-proof-check={check.result}>
                <StateDot state={CHECK_DOTS[check.result]} />
                <span className={css.label} title={check.label}>{check.label}</span>
                <span className={css.status}>{t(`proof.check.${check.result}`)}</span>
              </li>
            ))}
          </ul>
        )}
        {more(data.checks.length)}
      </Part>
      <Part title={t('proof.decisions')}>
        {data.decisions.length === 0 ? <p className={css.note}>{t('proof.decisions.none')}</p> : (
          <ul className={css.list}>
            {data.decisions.slice(-ROW_LIMIT).map(({ id, label, outcome }) => (
              <li key={id} className={css.row} data-proof-decision={outcome ?? 'waiting'}>
                <span className={css.label} title={label}>{label}</span>
                <span className={css.status}>{t(`proof.decision.${outcome ?? 'waiting'}`)}</span>
              </li>
            ))}
          </ul>
        )}
        {more(data.decisions.length)}
      </Part>
      <Part title={t('proof.open')}>
        <ul className={css.open}>
          {proofGaps(data, files.length > 0).map(gap => <li key={gap}>{t(`proof.gap.${gap}`)}</li>)}
        </ul>
      </Part>
    </div>
  )
}
