/** The dialog that creates a mission with its acceptance checks and constraints. */
import { useCallback, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ConstraintOperator, CreateMissionRequest, MissionId } from '../types.ts'
import { splitCommand } from './argv.ts'
import type { MissionActions, T } from './face.ts'
import clsx from 'clsx'
import css from './MissionsPage.module.css'

interface CheckDraft {
  readonly key: number
  readonly title: string
  readonly command: string
  readonly required: boolean
}

interface ConstraintDraft {
  readonly key: number
  readonly title: string
  readonly metric: string
  readonly op: ConstraintOperator
  readonly value: string
  readonly relative: boolean
  readonly hard: boolean
}

const OPERATORS: readonly ConstraintOperator[] = ['<=', '<', '>=', '>', '==']
function CheckRow({ draft, onChange, onRemove, t }: {
  readonly draft: CheckDraft
  readonly onChange: (draft: CheckDraft) => void
  readonly onRemove: (key: number) => void
  readonly t: T
}) {
  const title = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...draft, title: event.target.value })
  }, [draft, onChange])
  const command = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...draft, command: event.target.value })
  }, [draft, onChange])
  const required = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...draft, required: event.target.checked })
  }, [draft, onChange])
  const remove = useCallback(() => { onRemove(draft.key) }, [draft.key, onRemove])
  return (
    <div className={css.draftRow}>
      <Input aria-label={t('create.criterionTitle')} placeholder={t('create.criterionTitle')} value={draft.title} onChange={title} />
      <Input aria-label={t('create.command')} placeholder={t('create.command')} value={draft.command} onChange={command} className={clsx(css.wide)} />
      <label className={css.inline}><input type="checkbox" checked={draft.required} onChange={required} />{t('create.required')}</label>
      <Button variant="ghost" size="sm" onClick={remove}>{t('create.remove')}</Button>
    </div>
  )
}

function ConstraintRow({ draft, onChange, onRemove, t }: {
  readonly draft: ConstraintDraft
  readonly onChange: (draft: ConstraintDraft) => void
  readonly onRemove: (key: number) => void
  readonly t: T
}) {
  const title = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...draft, title: event.target.value })
  }, [draft, onChange])
  const metric = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...draft, metric: event.target.value })
  }, [draft, onChange])
  const op = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    onChange({ ...draft, op: event.target.value as ConstraintOperator })
  }, [draft, onChange])
  const value = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...draft, value: event.target.value })
  }, [draft, onChange])
  const relative = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...draft, relative: event.target.checked })
  }, [draft, onChange])
  const hard = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...draft, hard: event.target.checked })
  }, [draft, onChange])
  const remove = useCallback(() => { onRemove(draft.key) }, [draft.key, onRemove])
  return (
    <div className={css.draftRow}>
      <Input aria-label={t('create.criterionTitle')} placeholder={t('create.criterionTitle')} value={draft.title} onChange={title} />
      <Input aria-label={t('create.metric')} placeholder={t('create.metric')} value={draft.metric} onChange={metric} />
      <select className={css.select} aria-label={t('create.operator')} value={draft.op} onChange={op}>
        {OPERATORS.map(operator => <option key={operator} value={operator}>{operator}</option>)}
      </select>
      <Input aria-label={t('create.bound')} inputMode="decimal" value={draft.value} onChange={value} className={clsx(css.narrow)} />
      <label className={css.inline}><input type="checkbox" checked={draft.relative} onChange={relative} />{t('create.relative')}</label>
      <label className={css.inline}><input type="checkbox" checked={draft.hard} onChange={hard} />{t('create.hard')}</label>
      <Button variant="ghost" size="sm" onClick={remove}>{t('create.remove')}</Button>
    </div>
  )
}

/**
 * Collect a mission and create it on the Host.
 * @param props - actions, copy, and the close and created callbacks.
 * @returns the dialog.
 */
export function CreateMissionDialog({ actions, t, onClose, onCreated }: {
  readonly actions: MissionActions
  readonly t: T
  readonly onClose: () => void
  readonly onCreated: (missionId: MissionId) => void
}) {
  const [title, setTitle] = useState('')
  const [objective, setObjective] = useState('')
  const [repository, setRepository] = useState('')
  const [baseRef, setBaseRef] = useState('HEAD')
  const [maxCandidates, setMaxCandidates] = useState('4')
  const [maxAgents, setMaxAgents] = useState('3')
  const keys = useRef(1)
  const [checks, setChecks] = useState<readonly CheckDraft[]>([{ key: 0, title: '', command: '', required: true }])
  const [constraints, setConstraints] = useState<readonly ConstraintDraft[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const bind = (set: (value: string) => void) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { set(event.target.value) }
  const changeCheck = useCallback((draft: CheckDraft) => { setChecks(rows => rows.map(row => row.key === draft.key ? draft : row)) }, [])
  const removeCheck = useCallback((key: number) => { setChecks(rows => rows.filter(row => row.key !== key)) }, [])
  const addCheck = useCallback(() => { setChecks(rows => [...rows, { key: keys.current++, title: '', command: '', required: true }]) }, [])
  const changeConstraint = useCallback((draft: ConstraintDraft) => {
    setConstraints(rows => rows.map(row => row.key === draft.key ? draft : row))
  }, [])
  const removeConstraint = useCallback((key: number) => { setConstraints(rows => rows.filter(row => row.key !== key)) }, [])
  const addConstraint = useCallback(() => {
    setConstraints(rows => [...rows, { key: keys.current++, title: '', metric: '', op: '<=', value: '', relative: false, hard: true }])
  }, [])
  const submit = useCallback((event: FormEvent) => {
    event.preventDefault()
    const criteria: NonNullable<CreateMissionRequest['acceptanceCriteria']>[number][] = []
    for (const check of checks.filter(row => row.title.trim().length > 0)) {
      const argv = check.command.trim().length === 0 ? undefined : splitCommand(check.command)
      criteria.push({ title: check.title, required: check.required, ...argv === undefined ? { kind: 'manual' as const } : { argv } })
    }
    const request: CreateMissionRequest = {
      title,
      objective,
      repository: repository.trim(),
      baseRef: baseRef.trim() || 'HEAD',
      acceptanceCriteria: criteria,
      constraints: constraints.filter(row => row.title.trim().length > 0).map(row => ({
        title: row.title, metric: row.metric.trim(), op: row.op, value: Number(row.value), hard: row.hard, relativeToBaseline: row.relative,
      })),
      budget: { maxCandidates: Number(maxCandidates), maxConcurrentAgents: Number(maxAgents) },
    }
    setBusy(true)
    void actions.create(request).then((outcome) => {
      setBusy(false)
      if (outcome.ok) onCreated(outcome.value)
      else setMessage(outcome.message)
    })
  }, [actions, baseRef, checks, constraints, maxAgents, maxCandidates, objective, onCreated, repository, title])
  return (
    <Modal
      open
      onClose={onClose}
      title={t('create.title')}
      description={t('create.description')}
      closeLabel={t('create.close')}
      contentClassName={clsx(css.dialogContent)}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>{t('create.cancel')}</Button>
          <Button variant="primary" type="submit" form="mission-create" disabled={busy}>{t('create.submit')}</Button>
        </>
      )}
    >
      <form id="mission-create" className={css.createForm} onSubmit={submit}>
        <label className={css.field}><span>{t('create.name')}</span><Input required value={title} onChange={bind(setTitle)} data-modal-autofocus="" /></label>
        <label className={css.field}><span>{t('create.objective')}</span><textarea className={css.textarea} required rows={3} value={objective} onChange={bind(setObjective)} /></label>
        <div className={css.formRow}>
          <label className={css.field}><span>{t('create.repository')}</span><Input required value={repository} onChange={bind(setRepository)} className={clsx(css.wide)} /></label>
          <label className={css.field}><span>{t('create.baseRef')}</span><Input value={baseRef} onChange={bind(setBaseRef)} /></label>
        </div>
        <fieldset className={css.fieldset}>
          <legend>{t('create.criteria')}</legend>
          {checks.map(draft => <CheckRow key={draft.key} draft={draft} onChange={changeCheck} onRemove={removeCheck} t={t} />)}
          <div><Button variant="outline" size="sm" onClick={addCheck}>{t('create.addCriterion')}</Button></div>
        </fieldset>
        <fieldset className={css.fieldset}>
          <legend>{t('create.constraints')}</legend>
          {constraints.map(draft => (
            <ConstraintRow key={draft.key} draft={draft} onChange={changeConstraint} onRemove={removeConstraint} t={t} />
          ))}
          <div><Button variant="outline" size="sm" onClick={addConstraint}>{t('create.addConstraint')}</Button></div>
        </fieldset>
        <div className={css.formRow}>
          <label className={css.field}><span>{t('create.maxCandidates')}</span><Input type="number" min={1} value={maxCandidates} onChange={bind(setMaxCandidates)} className={clsx(css.narrow)} /></label>
          <label className={css.field}><span>{t('create.maxAgents')}</span><Input type="number" min={1} value={maxAgents} onChange={bind(setMaxAgents)} className={clsx(css.narrow)} /></label>
        </div>
        {message !== null && <p className={css.error} role="alert">{message}</p>}
      </form>
    </Modal>
  )
}
