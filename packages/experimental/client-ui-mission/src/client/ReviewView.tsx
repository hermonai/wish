/** Line review of one candidate: changed files, a unified diff with line comments, and the batch that goes to its agent. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ChangeEvent, MouseEvent } from 'react'
import clsx from 'clsx'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CandidateFileDiff, CandidateId, LineRange, MissionDetail, ReviewAnnotation } from '../types.ts'
import type { MissionActions, T } from './face.ts'
import { diffRows } from './diff-rows.ts'
import type { DiffRow } from './diff-rows.ts'
import css from './MissionsPage.module.css'

const ROW_MARKER: Readonly<Record<DiffRow['kind'], string>> = { context: ' ', added: '+', removed: '-' }

function AnnotationNote({ annotation, actions, t }: {
  readonly annotation: ReviewAnnotation
  readonly actions: MissionActions
  readonly t: T
}) {
  const remove = useCallback(() => { void actions.settleAnnotation(annotation.id, 'deleted') }, [actions, annotation.id])
  const resolve = useCallback(() => { void actions.settleAnnotation(annotation.id, 'resolved') }, [actions, annotation.id])
  const where = annotation.range === null ? annotation.path : `${annotation.path}:${annotation.range.start}–${annotation.range.end}`
  return (
    <li className={clsx(css.note, annotation.status === 'outdated' && css.noteOutdated)}>
      <div className={css.noteHead}>
        <span className={css.mono}>{where}</span>
        {annotation.status === 'submitted' && <Tag tone="info">{t('review.submitted')}</Tag>}
        {annotation.status === 'outdated' && <Tag tone="warning">{t('review.outdated', { reason: annotation.outdatedReason ?? '' })}</Tag>}
      </div>
      <p>{annotation.body}</p>
      <div className={css.noteActions}>
        {annotation.status === 'draft' && <Button variant="ghost" size="sm" onClick={remove}>{t('review.deleteDraft')}</Button>}
        {annotation.status !== 'draft' && annotation.status !== 'resolved' && <Button variant="ghost" size="sm" onClick={resolve}>{t('review.resolve')}</Button>}
      </div>
    </li>
  )
}

function DiffTable({ rows, selection, notes, onLine }: {
  readonly rows: readonly DiffRow[]
  readonly selection: LineRange | null
  readonly notes: ReadonlyMap<number, number>
  readonly onLine: (line: number, extend: boolean) => void
}) {
  const click = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    onLine(Number(event.currentTarget.dataset.line), event.shiftKey)
  }, [onLine])
  return (
    <div className={css.code} role="table">
      {rows.map((row, index) => {
        const selected = row.line !== null && selection !== null && row.line >= selection.start && row.line <= selection.end
        return (
          <div key={index} role="row" className={clsx(css.codeRow, css[row.kind], selected && css.codeSelected)}>
            <span role="cell" className={css.gutter}>
              {row.line !== null && <button type="button" data-line={row.line} className={css.lineButton} onClick={click}>{row.line}</button>}
            </span>
            <span role="cell" className={css.marker}>{ROW_MARKER[row.kind]}</span>
            <span role="cell" className={css.codeText}>{row.text}</span>
            {row.line !== null && (notes.get(row.line) ?? 0) > 0 && <span className={css.noteDot} aria-hidden="true">{notes.get(row.line)}</span>}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Render the review of one candidate.
 * @param props - the mission detail, actions, copy, and the candidate to open first.
 * @returns the review view.
 */
export function ReviewView({ detail, actions, t, initial }: {
  readonly detail: MissionDetail
  readonly actions: MissionActions
  readonly t: T
  readonly initial: CandidateId | null
}) {
  const reviewable = detail.candidates.filter(candidate => !candidate.baseline && candidate.status !== 'cleaned')
  const [candidateId, setCandidateId] = useState<CandidateId | null>(initial ?? reviewable[0]?.id ?? null)
  const candidate = reviewable.find(other => other.id === candidateId)
  const [path, setPath] = useState<string | null>(null)
  const [file, setFile] = useState<CandidateFileDiff | null>(null)
  const [selection, setSelection] = useState<LineRange | null>(null)
  const [body, setBody] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const firstPath = candidate?.changedFiles[0]?.path ?? null
  const shownPath = path ?? firstPath
  const revision = candidate?.revision ?? null
  useEffect(() => {
    setFile(null)
    setSelection(null)
    if (candidateId === null || shownPath === null) return
    let current = true
    void actions.fileDiff(candidateId, shownPath).then((outcome) => {
      if (!current) return
      if (outcome.ok) setFile(outcome.value)
      else setMessage(outcome.message)
    })
    return () => { current = false }
  }, [actions, candidateId, shownPath, revision])
  const rows = useMemo(() => file === null ? [] : diffRows(file.baseText, file.candidateText), [file])
  const annotations = detail.annotations.filter(annotation => annotation.candidateId === candidateId)
  const drafts = annotations.filter(annotation => annotation.status === 'draft')
  const notes = useMemo(() => {
    const counts = new Map<number, number>()
    for (const annotation of annotations) {
      if (annotation.path !== shownPath || annotation.range === null || annotation.status === 'resolved' || annotation.status === 'outdated') continue
      counts.set(annotation.range.start, (counts.get(annotation.range.start) ?? 0) + 1)
    }
    return counts
  }, [annotations, shownPath])
  const onCandidate = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    setCandidateId(event.target.value as CandidateId)
    setPath(null)
  }, [])
  const onFile = useCallback((event: MouseEvent<HTMLButtonElement>) => { setPath(event.currentTarget.dataset.path ?? null) }, [])
  const onLine = useCallback((line: number, extend: boolean) => {
    setSelection(previous => extend && previous !== null
      ? { start: Math.min(previous.start, line), end: Math.max(previous.end, line) }
      : { start: line, end: line })
  }, [])
  const onBody = useCallback((event: ChangeEvent<HTMLTextAreaElement>) => { setBody(event.target.value) }, [])
  const addDraft = useCallback(() => {
    if (candidateId === null || shownPath === null || selection === null) return
    void actions.annotate({ candidateId, path: shownPath, range: selection, body }).then((outcome) => {
      setMessage(outcome.ok ? null : outcome.message)
      if (outcome.ok) {
        setBody('')
        setSelection(null)
      }
    })
  }, [actions, body, candidateId, selection, shownPath])
  const send = useCallback(() => {
    if (candidateId === null) return
    void actions.submitReview(candidateId).then((outcome) => { setMessage(outcome.ok ? null : outcome.message) })
  }, [actions, candidateId])
  if (reviewable.length === 0 || candidate === undefined) return <p className={css.muted}>{t('review.noFiles')}</p>
  return (
    <div className={css.review}>
      <div className={css.reviewBar}>
        <label className={css.field}>
          <span>{t('review.candidate')}</span>
          <select className={css.select} value={candidate.id} onChange={onCandidate}>
            {reviewable.map(other => <option key={other.id} value={other.id}>{other.label}</option>)}
          </select>
        </label>
        <p className={css.muted}>{t('review.lineHint')}</p>
      </div>
      {message !== null && <p className={css.error} role="alert">{message}</p>}
      <div className={css.reviewBody}>
        <nav className={css.fileList} aria-label={t('review.files')}>
          {candidate.changedFiles.length === 0 && <p className={css.muted}>{t('review.noFiles')}</p>}
          {candidate.changedFiles.map(changed => (
            <button key={changed.path} type="button" data-path={changed.path} onClick={onFile}
              className={clsx(css.fileButton, changed.path === shownPath && css.selectedRow)}>
              <span className={css.mono}>{changed.path}</span>
              <span className={css.added}>{t('candidates.lines', { additions: changed.additions, deletions: changed.deletions })}</span>
            </button>
          ))}
        </nav>
        <div className={css.diffPane}>
          {shownPath === null && <p className={css.muted}>{t('review.pickFile')}</p>}
          {file !== null && file.candidateText === null && <p className={css.muted}>{t('review.deleted')}</p>}
          {file !== null && file.baseText === null && <Tag tone="success">{t('review.added')}</Tag>}
          {file?.truncated === true && <p className={css.muted}>{t('review.truncated')}</p>}
          {file !== null && <DiffTable rows={rows} selection={selection} notes={notes} onLine={onLine} />}
          {selection !== null && (
            <div className={css.composer}>
              <label className={css.field}>
                <span>{t('review.comment', { start: selection.start, end: selection.end })}</span>
                <textarea className={css.textarea} rows={3} value={body} onChange={onBody} placeholder={t('review.placeholder')} />
              </label>
              <Button variant="outline" size="sm" disabled={body.trim().length === 0} onClick={addDraft}>{t('review.addDraft')}</Button>
            </div>
          )}
        </div>
      </div>
      <section className={css.notes}>
        <h3>{t('review.drafts')}</h3>
        <ul className={css.noteList}>
          {annotations.filter(annotation => annotation.status !== 'resolved').map(annotation => <AnnotationNote key={annotation.id} annotation={annotation} actions={actions} t={t} />)}
        </ul>
        {drafts.length > 0 && (
          <Button variant="primary" size="sm" onClick={send}>{t('review.send', { count: drafts.length, candidate: candidate.label })}</Button>
        )}
      </section>
    </div>
  )
}
