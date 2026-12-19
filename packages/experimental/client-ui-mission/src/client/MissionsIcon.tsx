/** Decorative occupant of the Missions sidebar entry. */
import { IconGoalOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the goal glyph at the size the sidebar asks for; the sidebar owns the accessible label.
 * @param props - the sidebar's icon share.
 * @returns decorative icon.
 */
export function MissionsIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <IconGoalOutlineRegular size={size} />
}
