/** Decorative occupant of the Missions sidebar entry. */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the MapleAI mark at the size the sidebar asks for; the sidebar owns the accessible label.
 * @param props - the sidebar's icon share.
 * @returns decorative icon.
 */
export function MissionsIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <MapleMark size={size} />
}

/** MapleAI desktop tools mark for the local Missions workspace. */
export function MapleMark({ size }: { readonly size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path fill="#999b9e" d="M50 2 60 22 70 16 66 40 81 27 84 36 98 33 92 49 98 54 70 74 73 83 53 80 53 98 47 98 47 80 27 83 30 74 2 54 8 49 2 33 16 36 19 27 34 40 30 16 40 22Z" />
      <path fill="#d82241" stroke="white" strokeWidth="4" d="M32 36 57 43 A14 14 0 1 1 39 61Z" />
      <ellipse fill="white" opacity=".48" cx="47" cy="51" rx="4" ry="5" />
    </svg>
  )
}
