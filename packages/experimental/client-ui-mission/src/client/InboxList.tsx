/** Open attention items with their options, newest and most urgent first. */
import { useCallback, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import clsx from 'clsx'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { AttentionItem, AttentionOption, MissionId, MissionSummary } from '../types.ts'
import type { MissionActions, T } from './face.ts'
import css from './MissionsPage.module.css'

function OptionButton({ item, option, busy, onAnswer, t }: {
  readonly item: AttentionItem
  readonly option: AttentionOption
  readonly busy: boolean
  readonly onAnswer: (item: AttentionItem, option: AttentionOption) => void
  readonly t: T
}) {
  const answer = useCallback(() => { onAnswer(item, option) }, [onAnswer, item, option])
  if (option.mode === 'route') {
    return <span className={css.routed} title={option.effect}>{option.label} · {t('inbox.routed')}</span>
  }
  return (
    <Button variant={option.reversible ? 'outline' : 'primary'} size="sm" disabled={busy} title={option.effect} onClick={answer}>
      {option.label}
      {!option.reversible && <span className={css.irreversible}>{t('inbox.irreversible')}</span>}
    </Button>
  )
}

function InboxItem({ item, missionTitle, busy, onAnswer, onDismiss, onOpenMission, t }: {
  readonly item: AttentionItem
  readonly missionTitle: string | undefined
  readonly busy: boolean
  readonly onAnswer: (item: AttentionItem, option: AttentionOption) => void
  readonly onDismiss: (item: AttentionItem) => void
  readonly onOpenMission: ((missionId: MissionId) => void) | undefined
  readonly t: T
}) {
  const dismiss = useCallback(() => { onDismiss(item) }, [onDismiss, item])
  const open = useCallback(() => { onOpenMission?.(item.missionId) }, [onOpenMission, item.missionId])
  const routed = item.options.every(option => option.mode === 'route')
  return (
    <li className={clsx(css.inboxItem, item.priority === 'high' && css.inboxHigh)} tabIndex={-1} data-attention={item.id}>
      <div className={css.inboxHead}>
        <Tag tone={item.priority === 'high' ? 'warning' : 'info'}>{t(`kind.${item.kind}`)}</Tag>
        <strong>{item.title}</strong>
        {item.occurrences > 1 && <span className={css.muted}>{t('inbox.repeated', { count: item.occurrences })}</span>}
      </div>
      {missionTitle !== undefined && onOpenMission !== undefined && (
        <button type="button" className={css.linkButton} onClick={open}>{missionTitle}</button>
      )}
      <p className={css.inboxDetail}>{item.detail}</p>
      <p className={css.inboxWhy}><span>{t('inbox.why')}</span> {item.why}</p>
      <div className={css.inboxActions}>
        {item.options.map(option => <OptionButton key={option.id} item={item} option={option} busy={busy} onAnswer={onAnswer} t={t} />)}
        {!routed && <Button variant="ghost" size="sm" disabled={busy} onClick={dismiss}>{t('inbox.dismiss')}</Button>}
      </div>
    </li>
  )
}

/**
 * Render attention items. Arrow keys and `j`/`k` move between items; the
 * "Next decision" button focuses the first one.
 * @param props - items, actions, copy, and the missions they belong to.
 * @returns the list.
 */
export function InboxList({ items, actions, t, missions, onOpenMission }: {
  readonly items: readonly AttentionItem[]
  readonly actions: MissionActions
  readonly t: T
  readonly missions?: readonly MissionSummary[]
  readonly onOpenMission?: (missionId: MissionId) => void
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const list = useRef<HTMLOListElement>(null)
  const settle = useCallback(async (attentionId: AttentionItem['id'], optionId: string | null) => {
    setBusy(true)
    const outcome = await actions.answer(attentionId, optionId)
    setBusy(false)
    setMessage(outcome.ok ? null : outcome.message)
  }, [actions])
  const answer = useCallback((item: AttentionItem, option: AttentionOption) => { void settle(item.id, option.id) }, [settle])
  const dismiss = useCallback((item: AttentionItem) => { void settle(item.id, null) }, [settle])
  const focusAt = useCallback((index: number) => {
    const rows = list.current?.querySelectorAll<HTMLLIElement>('li[data-attention]')
    rows?.[Math.max(0, Math.min(index, rows.length - 1))]?.focus()
  }, [])
  const next = useCallback(() => { focusAt(0) }, [focusAt])
  const onKeyDown = useCallback((event: KeyboardEvent<HTMLOListElement>) => {
    const rows = [...(list.current?.querySelectorAll<HTMLLIElement>('li[data-attention]') ?? [])]
    const index = rows.findIndex(row => row === document.activeElement)
    if (event.key === 'ArrowDown' || event.key === 'j') {
      event.preventDefault()
      focusAt(index + 1)
    } else if (event.key === 'ArrowUp' || event.key === 'k') {
      event.preventDefault()
      focusAt(index - 1)
    }
  }, [focusAt])
  if (items.length === 0) return <p className={css.muted}>{t('inbox.empty')}</p>
  const titles = new Map(missions?.map(mission => [mission.id, mission.title]))
  return (
    <div className={css.inbox}>
      <div className={css.inboxToolbar}>
        <span className={css.muted}>{t('inbox.count', { count: items.length })}</span>
        <Button variant="outline" size="sm" onClick={next}>{t('inbox.next')}</Button>
      </div>
      {message !== null && <p className={css.error} role="alert">{message}</p>}
      <ol className={css.inboxList} ref={list} onKeyDown={onKeyDown}>
        {items.map(item => (
          <InboxItem key={item.id} item={item} missionTitle={titles.get(item.missionId)} busy={busy}
            onAnswer={answer} onDismiss={dismiss} onOpenMission={onOpenMission} t={t} />
        ))}
      </ol>
    </div>
  )
}
