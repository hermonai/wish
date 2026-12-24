// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { WingMark } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { WingMarkState } from '@deepseek-ai/dsh-client-ui-primitives/client'

afterEach(cleanup)

it.each<[WingMarkState, number, number]>([
  ['asked', 1, 0], ['ongoing', 2, 0], ['warning', 2, 1], ['done', 2, 0], ['error', 2, 0], ['idle', 2, 0],
])('draws %s with %i wings and %i knots', (state, wings, knots) => {
  const { container } = render(<WingMark state={state} />)
  const mark = container.querySelector('svg')
  expect(mark?.getAttribute('data-state')).toBe(state)
  expect(mark?.getAttribute('aria-hidden')).toBe('true')
  expect(mark?.querySelectorAll('polygon')).toHaveLength(wings)
  expect(mark?.querySelectorAll('circle')).toHaveLength(knots)
})
