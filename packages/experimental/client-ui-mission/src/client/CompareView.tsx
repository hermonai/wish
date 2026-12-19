/** Side-by-side evidence: each check and constraint against the baseline and every candidate. */
import { useCallback, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CandidateComparison, CandidateId, MissionConstraint, MissionDetail } from '../types.ts'
import type { MissionActions, T } from './face.ts'
import { checkTone, eligibilityTone, metricText } from './format.ts'
import css from './MissionsPage.module.css'

function boundText(constraint: MissionConstraint, t: T): string {
  const bound = constraint.relativeToBaseline ? t('compare.relative', { value: metricText(constraint.value) }) : metricText(constraint.value)
  return `${constraint.metric} ${constraint.op} ${bound}`
}

function SelectCell({ row, detail, actions, t, closed }: {
  readonly row: CandidateComparison
  readonly detail: MissionDetail
  readonly actions: MissionActions
  readonly t: T
  readonly closed: boolean
}) {
  const [exception, setException] = useState('')
  const [asking, setAsking] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const selected = detail.mission.selectedCandidateId === row.candidateId
  const select = useCallback((written: string | null) => {
    void actions.select(detail.mission.id, row.candidateId, written).then((outcome) => {
      setMessage(outcome.ok ? null : outcome.message)
      if (outcome.ok) setAsking(false)
    })
  }, [actions, detail.mission.id, row.candidateId])
  const plain = useCallback(() => { select(null) }, [select])
  const ask = useCallback(() => { setAsking(true) }, [])
  const written = useCallback(() => { select(exception) }, [select, exception])
  const onException = useCallback((event: ChangeEvent<HTMLTextAreaElement>) => { setException(event.target.value) }, [])
  if (selected) return <Tag tone="solid">{t('compare.selected')}</Tag>
  if (closed) return null
  return (
    <div className={css.selectCell}>
      {row.eligibility === 'eligible'
        ? <Button variant="primary" size="sm" onClick={plain}>{t('compare.select')}</Button>
        : !asking && <Button variant="ghost" size="sm" onClick={ask}>{t('compare.selectException')}</Button>}
      {asking && (
        <>
          <textarea className={css.textarea} rows={3} value={exception} onChange={onException} aria-label={t('compare.exceptionPrompt')} placeholder={t('compare.exceptionPrompt')} />
          <Button variant="outline" size="sm" disabled={exception.trim().length === 0} onClick={written}>{t('compare.select')}</Button>
        </>
      )}
      {message !== null && <p className={css.error} role="alert">{message}</p>}
    </div>
  )
}

/**
 * Render the comparison matrix. Columns are the baseline and each candidate;
 * eligibility and its reasons come first, then every check, then every
 * constraint with the measured value. No row adds up to a score.
 * @param props - the mission detail, actions, copy, and whether the mission is closed.
 * @returns the comparison table.
 */
export function CompareView({ detail, actions, t, closed }: {
  readonly detail: MissionDetail
  readonly actions: MissionActions
  readonly t: T
  readonly closed: boolean
}) {
  const { comparison, mission } = detail
  const columns: readonly CandidateComparison[] = comparison.baseline === null
    ? comparison.candidates
    : [comparison.baseline, ...comparison.candidates]
  const baselineId: CandidateId | null = comparison.baseline?.candidateId ?? null
  return (
    <div className={css.compare}>
      <p className={css.muted}>{t('compare.caption')}</p>
      <div className={css.tableScroll}>
        <table className={css.matrix}>
          <thead>
            <tr>
              <th scope="col">{t('compare.criterion')}</th>
              {columns.map(row => (
                <th scope="col" key={row.candidateId}>
                  <span className={css.columnLabel}>{row.label}</span>
                  {row.candidateId === baselineId && <Tag tone="neutral">{t('executor.baseline')}</Tag>}
                  {row.executor.kind === 'scripted' && <Tag tone="warning">{t('executor.scripted')}</Tag>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className={css.eligibilityRow}>
              <th scope="row">{t('compare.eligibility')}</th>
              {columns.map(row => (
                <td key={row.candidateId}>
                  <Tag tone={eligibilityTone(row.eligibility)}>{t(`eligibility.${row.eligibility}`)}</Tag>
                  <ul className={css.reasons}>
                    {row.reasons.filter(reason => reason.code !== 'satisfied').map(reason => <li key={`${reason.code}-${reason.criterionId ?? reason.constraintId ?? ''}`}>{reason.message}</li>)}
                  </ul>
                </td>
              ))}
            </tr>
            {mission.acceptanceCriteria.map(criterion => (
              <tr key={criterion.id}>
                <th scope="row">
                  {criterion.title}
                  {!criterion.required && <span className={css.muted}> · {t('compare.optional')}</span>}
                </th>
                {columns.map((row) => {
                  const status = row.checks[criterion.id]
                  return <td key={row.candidateId}>{status === undefined ? <span className={css.muted}>{t('compare.noRun')}</span> : <Tag tone={checkTone(status)}>{t(`check.${status}`)}</Tag>}</td>
                })}
              </tr>
            ))}
            {mission.constraints.map(constraint => (
              <tr key={constraint.id}>
                <th scope="row">
                  {constraint.title}
                  <span className={css.constraintBound}>{boundText(constraint, t)}{!constraint.hard && ` · ${t('compare.soft')}`}</span>
                </th>
                {columns.map((row) => {
                  const value = row.metrics[constraint.metric]
                  const broken = row.reasons.some(reason => reason.constraintId === constraint.id)
                  return <td key={row.candidateId} className={broken ? css.violated : undefined}>{value === undefined ? '—' : metricText(value)}</td>
                })}
              </tr>
            ))}
            <tr>
              <th scope="row">{t('compare.changes')}</th>
              {columns.map(row => (
                <td key={row.candidateId}>
                  {t('candidates.files', { count: row.changedFiles })}{' '}
                  <span className={css.added}>{t('candidates.lines', { additions: row.additions, deletions: row.deletions })}</span>
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{t('compare.comments')}</th>
              {columns.map(row => <td key={row.candidateId}>{row.openAnnotations}</td>)}
            </tr>
            <tr>
              <th scope="row" />
              {columns.map(row => (
                <td key={row.candidateId}>
                  {row.candidateId !== baselineId && <SelectCell row={row} detail={detail} actions={actions} t={t} closed={closed} />}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
