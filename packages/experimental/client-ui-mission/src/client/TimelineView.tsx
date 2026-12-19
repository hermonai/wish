/** Status history and verification evidence of one mission. */
import { Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { MissionDetail } from '../types.ts'
import type { T } from './face.ts'
import { actorName, checkTone, shortId, timeOf } from './format.ts'
import css from './MissionsPage.module.css'

/**
 * Render the mission's history, newest first, and every verification run with its environment and per-check evidence.
 * @param props - the mission detail and copy.
 * @returns the timeline view.
 */
export function TimelineView({ detail, t }: { readonly detail: MissionDetail; readonly t: T }) {
  const labels = new Map(detail.candidates.map(candidate => [candidate.id, candidate.label]))
  const titles = new Map(detail.mission.acceptanceCriteria.map(criterion => [criterion.id, criterion.title]))
  return (
    <div className={css.timeline}>
      <section>
        <h3>{t('timeline.runs')}</h3>
        <ol className={css.runList}>
          {[...detail.runs].reverse().map(run => (
            <li key={run.id} className={css.run}>
              <div className={css.runHead}>
                <strong>{labels.get(run.candidateId) ?? run.candidateId}</strong>
                <span className={css.mono}>{t('detail.revision', { revision: shortId(run.revision) })}</span>
                <span className={css.mono}>{t('detail.base', { commit: shortId(run.baseCommit) })}</span>
                {run.status === 'interrupted' && <Tag tone="warning">{t('timeline.interrupted')}</Tag>}
                <span className={css.muted}>{timeOf(run.startedAt)}</span>
              </div>
              <p className={css.muted}>{t('timeline.environment', { ...run.environment })} · {t('timeline.by', { actor: actorName(run.requestedBy, t) })}</p>
              <ul className={css.results}>
                {run.results.map(result => (
                  <li key={result.criterionId}>
                    <Tag tone={checkTone(result.status)}>{t(`check.${result.status}`)}</Tag>
                    <span>{titles.get(result.criterionId) ?? result.criterionId}</span>
                    {result.exitCode !== null && <span className={css.mono}>{t('timeline.exit', { code: result.exitCode })}</span>}
                    <span className={css.mono}>{t('timeline.duration', { ms: Math.round(result.durationMs) })}</span>
                    {result.outputDigest !== null && <span className={css.mono}>{t('timeline.digest', { digest: shortId(result.outputDigest) })}</span>}
                    {result.note !== null && <span className={css.muted}>{result.note}</span>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h3>{t('timeline.history')}</h3>
        <ol className={css.history}>
          {[...detail.mission.history].reverse().map(entry => (
            <li key={entry.revision}>
              <span className={css.muted}>{timeOf(entry.at)}</span>
              <Tag tone="outline">{t(`status.${entry.to}`)}</Tag>
              <span>{entry.reason}</span>
              <span className={css.muted}>{t('timeline.by', { actor: actorName(entry.actor, t) })}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
