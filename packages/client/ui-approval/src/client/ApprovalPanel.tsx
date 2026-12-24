/** Composer adapter for one pending tool-approval waterfall. */
import type {} from '@deepseek-ai/dsh-working-directory/types'
import type { ApprovalCardInput, ApprovalComposerProps, PendingApproval } from './contract/slots.ts'

type Facts = NonNullable<ApprovalCardInput['facts']>

/** Copy of the two wider sandbox modes; any other mode keeps the requester's own sentence. */
const ACCESS_COPY = {
  'danger-full-access': { title: 'access.full.title', effect: 'access.full.effect' },
  'workspace-write': { title: 'access.write.title', effect: 'access.write.effect' },
} as const

function isExplained(mode: string | undefined): mode is keyof typeof ACCESS_COPY {
  return mode !== undefined && Object.hasOwn(ACCESS_COPY, mode)
}

/**
 * Render the shared card using the tool approval's one-shot decision policy.
 * @param props Selector-matched request and standard Slot props.
 * @returns The approval composer takeover.
 */
export function ApprovalPanel(props: ApprovalComposerProps) {
  const approval = props.matched
  const current = props.useProjection('workingDirectory')
  const createdIn = props.useSessions(snapshot => snapshot.byId[approval.sessionId]?.cwd)
  return props.renderFactorySlot('conversation.approval.card', {
    requestKey: approval.key,
    ...presentation(props, approval, current ?? createdIn),
    ...(approval.callId === undefined ? {} : { callId: approval.callId }),
    canAnswer: () => approval.answerable,
    onAllow: () => approval.answer('allowed-once'),
    onReject: () => approval.answer('rejected'),
  })
}

/** Say what is asked and what allowing it does; only facts the Host sent or the Session records appear. */
function presentation(
  { t, resolveReason }: Pick<ApprovalComposerProps, 't' | 'resolveReason'>,
  { access, displayReason, reason, toolName }: PendingApproval,
  directory: string | undefined,
): Pick<ApprovalCardInput, 'title' | 'facts'> {
  const askedBy = { label: t('fact.askedBy'), value: t('fact.tool', { toolName }) }
  if (access === undefined || !isExplained(access.mode)) {
    const text = displayReason === undefined ? reason : resolveReason(displayReason)
    return { title: text ?? t('escalation', { toolName }), facts: [askedBy] }
  }
  const { host, justification, mode } = access
  let place: Facts = []
  if (host !== undefined) {
    place = [{ label: t('fact.runsOn'), value: host.name }, { label: t('fact.runsIn'), value: host.directory, code: true }]
  } else if (directory !== undefined) {
    place = [{ label: t('fact.folder'), value: directory, code: true }]
  }
  return {
    title: t(ACCESS_COPY[mode].title),
    facts: [
      // The consequence comes first, so a short screen never cuts it off.
      { label: t('fact.effect'), value: t(ACCESS_COPY[mode].effect) },
      { label: t('fact.why'), value: justification },
      askedBy,
      ...place,
    ],
  }
}
