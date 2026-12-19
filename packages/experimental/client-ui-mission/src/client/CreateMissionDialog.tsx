/** The dialog that creates a mission with its acceptance checks and constraints. */
import { useCallback, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, SyntheticEvent } from 'react'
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
type KeysWith<D, V> = { [K in keyof D]: D[K] extends V ? K : never }[keyof D]

/** Props of one editable draft row. */
interface RowProps<D> {
  readonly draft: D
  readonly onChange: (draft: D) => void
  readonly onRemove: (key: number) => void
  readonly t: T
}

/** Change handlers that write one input's value or checked state into a draft row, and its removal. */
function useDraftFields<D extends { readonly key: number }>({ draft, onChange, onRemove }: RowProps<D>) {
  return useMemo(() => ({
    text: (key: KeysWith<D, string>) => (event: ChangeEvent<HTMLInputElement>) => { onChange({ ...draft, [key]: event.target.value }) },
    flag: (key: KeysWith<D, boolean>) => (event: ChangeEvent<HTMLInputElement>) => { onChange({ ...draft, [key]: event.target.checked }) },
    remove: () => { onRemove(draft.key) },
  }), [draft, onChange, onRemove])
}

function CheckRow(props: RowProps<CheckDraft>) {
  const { draft, t } = props
  const fields = useDraftFields(props)
  return (
    <div className={css.draftRow}>
      <Input aria-label={t('create.criterionTitle')} placeholder={t('create.criterionTitle')} value={draft.title} onChange={fields.text('title')} />
      <Input
        aria-label={t('create.command')} placeholder={t('create.command')} value={draft.command}
        onChange={fields.text('command')} className={clsx(css.wide)}
      />
      <label className={css.inline}><input type="checkbox" checked={draft.required} onChange={fields.flag('required')} />{t('create.required')}</label>
      <Button variant="ghost" size="sm" onClick={fields.remove}>{t('create.remove')}</Button>
    </div>
  )
}

function ConstraintRow(props: RowProps<ConstraintDraft>) {
  const { draft, onChange, t } = props
  const fields = useDraftFields(props)
  const op = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    onChange({ ...draft, op: OPERATORS.find(operator => operator === event.target.value) ?? draft.op })
  }, [draft, onChange])
  return (
    <div className={css.draftRow}>
      <Input aria-label={t('create.criterionTitle')} placeholder={t('create.criterionTitle')} value={draft.title} onChange={fields.text('title')} />
      <Input aria-label={t('create.metric')} placeholder={t('create.metric')} value={draft.metric} onChange={fields.text('metric')} />
      <select className={css.select} aria-label={t('create.operator')} value={draft.op} onChange={op}>
        {OPERATORS.map(operator => <option key={operator} value={operator}>{operator}</option>)}
      </select>
      <Input aria-label={t('create.bound')} inputMode="decimal" value={draft.value} onChange={fields.text('value')} className={clsx(css.narrow)} />
      <label className={css.inline}><input type="checkbox" checked={draft.relative} onChange={fields.flag('relative')} />{t('create.relative')}</label>
      <label className={css.inline}><input type="checkbox" checked={draft.hard} onChange={fields.flag('hard')} />{t('create.hard')}</label>
      <Button variant="ghost" size="sm" onClick={fields.remove}>{t('create.remove')}</Button>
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
  const submit = useCallback((event: SyntheticEvent) => {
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
