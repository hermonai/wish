/**
 * Viewport-fit hook for overlays of a card (slash menu, popupSelect): the overlay opens above its card and grows
 * upward, or below it when the card stands near the top of the window.
 */
import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import { overlayTopMargin } from './overlay-top-margin.ts'

/**
 * Safe distance kept between the overlay and the viewport edges (mirrors
 * the Menu portal margin); the frame's overlay inset widens the top one.
 */
const MARGIN = 12
/** Distance between an overlay and its card. */
const CARD_GAP = 4
/** Room above the card, in px, below which an overlay opens downward when that side has more room. */
const MIN_ABOVE = 240

/** Inline style that seats an overlay above or below its card. */
export interface AnchoredOverlayStyle {
  readonly maxHeight: number
  /** Offset from the card's top edge; present only when the overlay opens downward. */
  readonly top?: number
  readonly bottom?: 'auto'
}

function measure(overlay: HTMLElement, card: string, cap: number, margin: number): AnchoredOverlayStyle {
  const rect = overlay.closest(card)?.getBoundingClientRect()
  const limit = overlayTopMargin(margin)
  // Without a card the overlay keeps its bottom edge and only its height is limited.
  if (rect === undefined) return { maxHeight: Math.min(cap, Math.max(0, overlay.getBoundingClientRect().bottom - limit)) }
  const above = rect.top - CARD_GAP - limit
  const below = window.innerHeight - rect.bottom - CARD_GAP - MARGIN
  if (above < Math.min(cap, MIN_ABOVE) && below > above) {
    return { maxHeight: Math.min(cap, Math.max(0, below)), top: rect.height + CARD_GAP, bottom: 'auto' }
  }
  return { maxHeight: Math.min(cap, Math.max(0, above)) }
}

/**
 * Seat an overlay above its card, or below it when the card stands near the top of the window.
 * The overlay's CSS places it above; its containing block starts at the card's top edge.
 * @param ref - the overlay element; a null current (overlay closed) skips measuring.
 * @param card - selector of the ancestor card the overlay must not cover.
 * @param cap - design max-height in px (the clamp never exceeds it).
 * @param signal - re-measure trigger: pass the overlay's render state so card
 *   moves (composer growth) re-fit; resize/scroll re-fit while mounted.
 * @param margin - viewport top margin floor in px; the frame's overlay
 *   inset widens it. Callers under fixed chrome (the conversation header)
 *   raise it past their chrome's height.
 * @returns the inline style to apply.
 */
export function useAnchoredOverlay(
  ref: RefObject<HTMLElement | null>, card: string, cap: number, signal: unknown, margin: number = MARGIN,
): AnchoredOverlayStyle {
  const [seat, setSeat] = useState<AnchoredOverlayStyle>({ maxHeight: cap })
  useLayoutEffect(() => {
    const overlay = ref.current
    if (overlay === null) return
    const fit = () => {
      const next = measure(overlay, card, cap, margin)
      setSeat(current => current.maxHeight === next.maxHeight && current.top === next.top ? current : next)
    }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, true)
    return () => {
      window.removeEventListener('resize', fit)
      window.removeEventListener('scroll', fit, true)
    }
  }, [ref, card, cap, signal, margin])
  return seat
}
