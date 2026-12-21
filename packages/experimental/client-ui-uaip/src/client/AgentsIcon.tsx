/** Decorative occupant of the Agents sidebar entry. */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the mark at the size the sidebar asks for; the sidebar owns the accessible label.
 * @param props - the sidebar's icon share.
 * @returns decorative icon.
 */
export function AgentsIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <AgentsMark size={size} />
}

/** One governed centre with the agents around it. */
export function AgentsMark({ size }: { readonly size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 9V5.5M12 15v3.5M9.4 10.5 6.4 8.8M14.6 13.5l3 1.7M14.6 10.5l3-1.7M9.4 13.5l-3 1.7" />
      <circle cx="12" cy="4" r="1.5" />
      <circle cx="12" cy="20" r="1.5" />
      <circle cx="5" cy="8" r="1.5" />
      <circle cx="19" cy="16" r="1.5" />
      <circle cx="19" cy="8" r="1.5" />
      <circle cx="5" cy="16" r="1.5" />
    </svg>
  )
}
