/** One mission: what was asked, what needs a decision, what happened, and the checked result. */
import { useCallback, useState, useSyncExternalStore } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { Ability, Approval, MissionInput, MissionView, Receipt } from '../types.ts'
import { clock, eventName, reasonText, stateTone } from './face.ts'
import type { AgentActions, Outcome, T } from './face.ts'
import type { Live } from './source.ts'
import css from './AgentsPage.module.css'

function Scope({ approval, t }: { readonly approval: Approval; readonly t: T }) {
  return (
    <>
      <dl className={css.facts}>
        <dt>{t('scope.agent')}</dt>
        <dd><code>{approval.agent} {approval.version}</code></dd>
        <dt>{t('scope.tool')}</dt>
        <dd><code>{approval.tool}</code></dd>
        <dt>{t('scope.effect')}</dt>
        <dd>{t('scope.none')}</dd>
        <dt>{t('scope.evidence')}</dt>
        <dd>{approval.evidence.map(({ source, text }) => <blockquote key={source}>{text}<cite>{source}</cite></blockquote>)}</dd>
      </dl>
      <p className={css.digest}>{t('scope.digest')} <code>{approval.scope}</code></p>
    </>
  )
}

function Sent({ input, t }: { readonly input: MissionInput | 'untrusted'; readonly t: T }) {
  if (input === 'untrusted') return <p className={css.error} role="alert">{t('input.untrusted')}</p>
  return (
    <section className={css.sent}>
      <h4>{t('input.title')}</h4>
      <dl className={css.facts}>
        <dt>{t('input.says')}</dt>
        <dd>{input.title}</dd>
        <dt>{t('input.data')}</dt>
        <dd>{t(input.synthetic ? 'input.made_up' : 'input.real')}</dd>
        <dt>{t('input.claim')}</dt>
        <dd>{input.claim.map(({ name, value }) => <span key={name}><code>{name}</code> {value}</span>)}</dd>
        <dt>{t('input.subject')}</dt>
        <dd><code>{input.subject.id}</code><cite>{input.subject.sha256}</cite></dd>
      </dl>
      <details className={css.approved}>
        <summary>{t('input.show')}</summary>
        <pre className={css.exact} tabIndex={0}>{input.text}</pre>
      </details>
    </section>
  )
}

function Result({ receipt, t }: { readonly receipt: Receipt | 'untrusted'; readonly t: T }) {
  if (receipt === 'untrusted') return <p className={css.error} role="alert">{t('receipt.untrusted')}</p>
  return (
    <section className={css.card}>
      <h3>{t('receipt.title')}</h3>
      <dl className={css.facts}>
        {receipt.finding.map(({ name, value }) => [<dt key={`${name}-name`}>{name}</dt>, <dd key={name}>{value}</dd>])}
      </dl>
      <p className={css.checked}>{t('receipt.checked')}</p>
      <p className={css.digest}>
        {t('receipt.facts', { time: clock(receipt.completed), attempts: receipt.attempts, tokens: receipt.tokens })}
        {' '}<code>{receipt.digest}</code>
      </p>
    </section>
  )
}

/**
 * Render one followed mission.
 * @param props - the mission source, what this person may do, the actions, and copy.
 * @returns the panel.
 */
export function MissionPanel({ source, can, actions, t }: {
  readonly source: HostObservable<Live<MissionView>>
  readonly can: readonly Ability[]
  readonly actions: AgentActions
  readonly t: T
}) {
  const { value: mission, lost } = useSyncExternalStore(
    useCallback((reader: () => void) => source.subscribe(reader), [source]),
    () => source.getSnapshot(),
  )
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const act = useCallback((call: () => Promise<Outcome<void>>) => {
    setBusy(true)
    void (async () => {
      const outcome = await call()
      setBusy(false)
      setFailed(outcome.ok ? null : outcome.message)
    })()
  }, [])
  const id = mission === undefined || mission.approval === null
    ? undefined
    : { ecosystem: mission.ecosystem, missionId: mission.id, scope: mission.approval.scope }
  const approve = useCallback(() => { if (id !== undefined) act(() => actions.decide({ ...id, decision: 'approve' })) }, [act, actions, id])
  const reject = useCallback(() => { if (id !== undefined) act(() => actions.decide({ ...id, decision: 'reject' })) }, [act, actions, id])
  const stop = useCallback(() => { if (id !== undefined) act(() => actions.cancel(id)) }, [act, actions, id])
  if (mission === undefined) return <p className={css.muted}>{t(lost ? 'mission.missing' : 'page.loading')}</p>
  const { state, approval, input } = mission
  const open = state === 'awaiting_approval' || state === 'approved' || state === 'running'
  return (
    <section className={css.stack}>
      <header className={css.head}>
        <h2>{mission.objective}</h2>
        <Tag tone={stateTone(state)}>{t(`state.${state}`)}</Tag>
        {open && can.includes('cancel') && <Button variant="outline" size="sm" disabled={busy} onClick={stop}>{t('mission.stop')}</Button>}
      </header>
      {(mission.offline || lost) && <p className={css.banner} role="status">{t('mission.offline')}</p>}
      {failed !== null && <p className={css.error} role="alert">{failed}</p>}
      {mission.reason !== null && <p className={css.banner}>{reasonText(mission.reason, t)}</p>}
      {state === 'stale' && <p className={css.banner}>{t('mission.stale')}</p>}
      {mission.notes.map(note => (
        <p key={`${note.at}-${note.surface}`} className={css.note}>
          <span>{note.text}</span>
          <span className={css.muted}>{t(`note.${note.kind}`, { surface: note.surface, time: clock(note.at) })}</span>
        </p>
      ))}
      {state === 'awaiting_approval' && approval !== null && (
        <section className={css.decision}>
          <h3>{t(can.includes('approve') ? 'decide.title' : 'decide.waiting')}</h3>
          <p>{t(can.includes('approve') ? 'decide.body' : 'decide.elsewhere')}</p>
          {input !== null && <Sent input={input} t={t} />}
          {input !== null && input !== 'untrusted' && <p>{t('input.effect')}</p>}
          <Scope approval={approval} t={t} />
          {mission.deadline !== null && <p className={css.muted}>{t('decide.deadline', { time: clock(mission.deadline) })}</p>}
          {can.includes('approve') && input !== 'untrusted' && (
            <div className={css.actions}>
              <Button variant="primary" disabled={busy || mission.offline} onClick={approve}>{t('decide.approve')}</Button>
              <Button variant="outline" disabled={busy || mission.offline} onClick={reject}>{t('decide.reject')}</Button>
            </div>
          )}
        </section>
      )}
      {mission.receipt !== null && <Result receipt={mission.receipt} t={t} />}
      <section>
        <h3>{t('log.title')}</h3>
        <ol className={css.log}>
          {mission.events.map(event => (
            <li key={event.id}>
              <time>{clock(event.at)}</time>
              <span>{eventName(event.type, t)}</span>
              {event.surface !== null && <span className={css.muted}>{event.surface}</span>}
            </li>
          ))}
        </ol>
      </section>
      {state !== 'awaiting_approval' && approval !== null && (
        <details className={css.approved}>
          <summary>{t('scope.show')}</summary>
          {input !== null && <Sent input={input} t={t} />}
          <Scope approval={approval} t={t} />
        </details>
      )}
    </section>
  )
}
