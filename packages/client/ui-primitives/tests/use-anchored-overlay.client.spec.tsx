// @vitest-environment jsdom
/**
 * `useAnchoredOverlay` seats an overlay beside its card and clamps it to the space
 * there, keeping a 12px viewport margin that widens to the frame's
 * published `--dsh-frame-top-clearance` (the macOS window strip).
 */
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { useAnchoredOverlay } from '../src/client/useAnchoredOverlay.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.documentElement.style.removeProperty('--dsh-frame-top-clearance')
})

/** Render the hook against an element whose bottom edge sits at `bottom`. */
function Probe({ cap, margin }: { cap: number; margin?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const { maxHeight } = useAnchoredOverlay(ref, '[data-card]', cap, 0, margin)
  return <div ref={ref} data-testid="probe" data-max-height={maxHeight} />
}

/** Pin jsdom's zero-size layout to a fixed bottom edge. */
function stubBottom(bottom: number): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, bottom - 100, 200, 100),
  )
}

describe('useAnchoredOverlay without a card', () => {
  it('clamps to the space above the bottom edge minus the 12px margin', () => {
    stubBottom(300)
    const { getByTestId } = render(<Probe cap={400} />)
    expect(getByTestId('probe').dataset.maxHeight).toBe('288')
  })

  it('widens the margin to the frame top clearance when published', () => {
    document.documentElement.style.setProperty('--dsh-frame-top-clearance', '48px')
    stubBottom(300)
    const { getByTestId } = render(<Probe cap={400} />)
    expect(getByTestId('probe').dataset.maxHeight).toBe('232')
  })

  it('keeps a caller-raised margin over a published smaller clearance', () => {
    document.documentElement.style.setProperty('--dsh-frame-top-clearance', '48px')
    stubBottom(300)
    const { getByTestId } = render(<Probe cap={400} margin={84} />)
    expect(getByTestId('probe').dataset.maxHeight).toBe('216')
  })

  it('never exceeds the design cap', () => {
    stubBottom(300)
    const { getByTestId } = render(<Probe cap={100} />)
    expect(getByTestId('probe').dataset.maxHeight).toBe('100')
  })
})

describe('useAnchoredOverlay of a card', () => {
  function Overlay() {
    const ref = useRef<HTMLDivElement>(null)
    const seat = useAnchoredOverlay(ref, '[data-card]', 400, 0, 84)
    return <div data-card=""><div ref={ref} data-testid="overlay" data-seat={JSON.stringify(seat)} /></div>
  }
  const seatFor = (top: number, height: number): unknown => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 600, height))
    return JSON.parse(render(<Overlay />).getByTestId('overlay').dataset.seat ?? '')
  }

  it('opens above a card that has room there', () => {
    vi.stubGlobal('innerHeight', 900)
    expect(seatFor(700, 100)).toEqual({ maxHeight: 400 })
  })

  it('opens below a card near the top of the window, clear of the card', () => {
    vi.stubGlobal('innerHeight', 900)
    expect(seatFor(180, 150)).toEqual({ maxHeight: 400, top: 154, bottom: 'auto' })
  })

  it('stays above when the room below is even smaller', () => {
    vi.stubGlobal('innerHeight', 400)
    expect(seatFor(250, 120)).toEqual({ maxHeight: 162 })
  })
})
