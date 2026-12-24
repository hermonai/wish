import clsx from 'clsx'
import type { StateDotState } from './StateDot.tsx'
import css from './WingMark.module.css'

/** The two wings and the knot of the Wish icon, on the icon's own 180-unit grid. */
const LEFT_WING = '25,68 0,177 67,110'
const RIGHT_WING = '67,110 177,0 136,177'

/** Progress of one task: a {@link StateDotState}, or `asked` while nothing has started. */
export type WingMarkState = StateDotState | 'asked'

/**
 * Draw how far a task has come as the two wings of the Wish icon. The left wing is the request and is always
 * filled. The right wing is the result: absent when only asked, outlined while work runs, dashed while the task
 * waits for the user, and filled when it has ended. A knot between the wings marks a task that needs the user.
 * @param props.state - progress to draw; `idle` is a task that ended earlier and carries no colour.
 * @param props.size - square edge in px; defaults to 14.
 * @param props.className - extra class for layout placement.
 * @returns the mark, which is `aria-hidden`; pair it with a text label.
 */
export function WingMark({ state, size = 14, className }: {
  state: WingMarkState
  size?: number | undefined
  className?: string | undefined
}) {
  return (
    <svg
      className={clsx(css.mark, className)}
      data-state={state}
      width={size}
      height={size}
      viewBox="-12 -10 200 200"
      aria-hidden="true"
      focusable="false"
    >
      <polygon className={css.request} points={LEFT_WING} />
      {state !== 'asked' && <polygon className={css.result} points={RIGHT_WING} />}
      {state === 'warning' && <circle className={css.knot} cx="67" cy="110" r="30" />}
    </svg>
  )
}
