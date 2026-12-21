/** Candidate cards with live agent activity, and the form that adds a candidate. */
import { useCallback, useState } from 'react'
import type { ChangeEvent, SyntheticEvent } from 'react'
import { Button, Input, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CandidateExecutor, CandidateId, MissionDetail, SolutionCandidate } from '../types.ts'
import type { MissionActions, Outcome, T } from './face.ts'
import { candidateDot } from './format.ts'
import css from './MissionsPage.module.css'

type ExecutorKind = CandidateExecutor['kind']

const EXECUTOR_TONE = { session: 'info', scripted: 'warning', baseline: 'neutral' } as const satisfies Record<ExecutorKind, string>

function executorLabel(executor: CandidateExecutor, t: T): string {
  switch (executor.kind) {
    case 'session': return t('executor.session')
    case 'scripted': return t('executor.scripted')
    case 'baseline': return t('executor.baseline')
  }
}

function AddCandidateForm({ detail, actions, t }: { readonly detail: MissionDetail; readonly actions: MissionActions; readonly t: T }) {
  const hasBaseline = detail.candidates.some(candidate => candidate.baseline)
  const [kind, setKind] = useState<ExecutorKind>(hasBaseline ? 'session' : 'baseline')
  const [label, setLabel] = useState('')
  const [approach, setApproach] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const onKind = useCallback((event: ChangeEvent<HTMLSelectElement>) => { setKind(event.target.value as ExecutorKind) }, [])
  const onLabel = useCallback((event: ChangeEvent<HTMLInputElement>) => { setLabel(event.target.value) }, [])
  const onApproach = useCallback((event: ChangeEvent<HTMLInputElement>) => { setApproach(event.target.value) }, [])
  const onName = useCallback((event: ChangeEvent<HTMLInputElement>) => { setName(event.target.value) }, [])
  const submit = useCallback((event: SyntheticEvent) => {
    event.preventDefault()
    let executor: CandidateExecutor = { kind: 'session', agentPreset: name.trim() || null }
    if (kind === 'baseline') executor = { kind: 'baseline' }
    else if (kind === 'scripted') executor = { kind: 'scripted', script: name.trim() }
    setBusy(true)
    void actions.addCandidate({ missionId: detail.mission.id, label: label.trim() || executorLabel(executor, t), approach, executor })
      .then((outcome: Outcome<CandidateId>) => {
        setBusy(false)
        setMessage(outcome.ok ? null : outcome.message)
        if (outcome.ok) {
          setLabel('')
          setApproach('')
          setName('')
          setKind(current => current === 'baseline' ? 'session' : current)
        }
      })
  }, [actions, approach, detail.mission.id, kind, label, name, t])
  return (
    <form className={css.addForm} onSubmit={submit}>
      <h3>{t('candidates.add')}</h3>
      <div className={css.formRow}>
        <label className={css.field}>
          <span>{t('candidates.executor')}</span>
          <select className={css.select} value={kind} onChange={onKind}>
            {!hasBaseline && <option value="baseline">{t('executor.baseline')}</option>}
            <option value="session">{t('executor.session')}</option>
            <option value="scripted">{t('executor.scripted')}</option>
          </select>
        </label>
        <label className={css.field}>
          <span>{t('candidates.label')}</span>
          <Input value={label} onChange={onLabel} />
        </label>
        {kind !== 'baseline' && (
          <label className={css.field}>
            <span>{kind === 'scripted' ? t('candidates.script') : t('candidates.preset')}</span>
            <Input value={name} onChange={onName} required={kind === 'scripted'} />
          </label>
        )}
      </div>
      {kind !== 'baseline' && (
        <label className={css.field}>
          <span>{t('candidates.approach')}</span>
          <Input value={approach} onChange={onApproach} />
        </label>
      )}
      {message !== null && <p className={css.error} role="alert">{message}</p>}
      <div><Button type="submit" variant="outline" size="sm" disabled={busy}>{t('candidates.create')}</Button></div>
    </form>
  )
}

function CandidateCard({ candidate, actions, t, closed, onReview }: {
  readonly candidate: SolutionCandidate
  readonly actions: MissionActions
  readonly t: T
  readonly closed: boolean
  readonly onReview: (candidateId: CandidateId) => void
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [unrecorded, setUnrecorded] = useState(false)
  const run = useCallback((action: () => Promise<Outcome<void>>, conflict = false) => {
    setBusy(true)
    void action().then((outcome) => {
      setBusy(false)
      setMessage(outcome.ok ? null : outcome.message)
      if (!outcome.ok && conflict) setUnrecorded(true)
      if (outcome.ok) setUnrecorded(false)
    })
  }, [])
  const start = useCallback(() => { run(() => actions.start(candidate.id)) }, [actions, candidate.id, run])
  const stop = useCallback(() => { run(() => actions.cancel(candidate.id)) }, [actions, candidate.id, run])
  const reject = useCallback(() => { run(() => actions.reject(candidate.id, '')) }, [actions, candidate.id, run])
  const cleanup = useCallback(() => { run(() => actions.cleanup(candidate.id, false), true) }, [actions, candidate.id, run])
  const preserve = useCallback(() => { run(() => actions.cleanup(candidate.id, true)) }, [actions, candidate.id, run])
  const review = useCallback(() => { onReview(candidate.id) }, [onReview, candidate.id])
  const additions = candidate.changedFiles.reduce((sum, file) => sum + file.additions, 0)
  const deletions = candidate.changedFiles.reduce((sum, file) => sum + file.deletions, 0)
  const working = candidate.status === 'running' || candidate.status === 'waiting'
  const startable = !candidate.baseline && ['ready', 'idle', 'failed', 'cancelled'].includes(candidate.status)
  return (
    <li className={css.card}>
      <div className={css.cardHead}>
        <StateDot state={candidateDot(candidate.status)} />
        <strong className={css.cardTitle}>{candidate.label}</strong>
        <Tag tone={EXECUTOR_TONE[candidate.executor.kind]}>
          {executorLabel(candidate.executor, t)}
        </Tag>
      </div>
      <p className={css.cardStatus}>
        {t(`candidate.status.${candidate.status}`)}
        {candidate.activity.currentTool !== null && <span className={css.muted}> · {t('candidates.tool', { tool: candidate.activity.currentTool })}</span>}
      </p>
      {candidate.approach.length > 0 && <p className={css.cardApproach}>{candidate.approach}</p>}
      <dl className={css.cardFacts}>
        <dt>{t('candidates.lastEvent')}</dt>
        <dd>{candidate.activity.lastEvent}</dd>
        <dt>{t('compare.changes')}</dt>
        <dd>
          {t('candidates.files', { count: candidate.changedFiles.length })}{' '}
          <span className={css.added}>{t('candidates.lines', { additions, deletions })}</span>
          {candidate.revisionRequests > 0 && <span className={css.muted}> · {t('candidates.revisions', { count: candidate.revisionRequests })}</span>}
        </dd>
        <dt>{t('candidates.branch')}</dt>
        <dd className={css.mono}>{candidate.branch}</dd>
        <dt>{t('candidates.checkout')}</dt>
        <dd className={css.mono}>{candidate.worktreePath}</dd>
      </dl>
      {candidate.error !== null && <p className={css.error}>{candidate.error}</p>}
      {message !== null && <p className={css.error} role="alert">{message}</p>}
      {!closed && candidate.status !== 'cleaned' && (
        <div className={css.cardActions}>
          {startable && <Button variant="primary" size="sm" disabled={busy} onClick={start}>{t('candidates.start')}</Button>}
          {working && <Button variant="outline" size="sm" disabled={busy} onClick={stop}>{t('candidates.stop')}</Button>}
          {candidate.changedFiles.length > 0 && <Button variant="outline" size="sm" onClick={review}>{t('candidates.review')}</Button>}
          {!candidate.baseline && !working && candidate.status !== 'rejected' && candidate.status !== 'selected' && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={reject}>{t('candidates.reject')}</Button>
          )}
          {!working && candidate.status !== 'selected' && (
            unrecorded
              ? <Button variant="outline" size="sm" disabled={busy} onClick={preserve}>{t('candidates.cleanupPreserve')}</Button>
              : <Button variant="ghost" size="sm" disabled={busy} onClick={cleanup}>{t('candidates.cleanup')}</Button>
          )}
        </div>
      )}
    </li>
  )
}

/**
 * Render a mission's candidates, baseline first.
 * @param props - the mission detail, actions, copy, whether the mission is closed, and the review opener.
 * @returns the candidates view.
 */
export function CandidatesView({ detail, actions, t, closed, onReview }: {
  readonly detail: MissionDetail
  readonly actions: MissionActions
  readonly t: T
  readonly closed: boolean
  readonly onReview: (candidateId: CandidateId) => void
}) {
  return (
    <div className={css.candidates}>
      {detail.candidates.length === 0 && <p className={css.muted}>{t('candidates.empty')}</p>}
      <ul className={css.cardGrid}>
        {detail.candidates.map(candidate => (
          <CandidateCard key={candidate.id} candidate={candidate} actions={actions} t={t} closed={closed} onReview={onReview} />
        ))}
      </ul>
      {!closed && <AddCandidateForm detail={detail} actions={actions} t={t} />}
    </div>
  )
}
