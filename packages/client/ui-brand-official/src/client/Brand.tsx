import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the Wish pixel W in the surrounding theme's foreground color.
 * @param props - Requested artwork width in pixels.
 * @returns decorative artwork for a named surface.
 */
export function OfficialBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return (
    <svg width={size} viewBox="0 0 128.68 52.64" fill="currentColor" aria-hidden="true">
      <polygon points="114.72 27.81 114.72 40.72 100.75 40.72 100.75 52.64 70.83 52.64 70.25 40.7 57.85 40.71 57.86 52.64 27.93 52.64 27.93 40.72 13.97 40.72 13.97 27.81 114.72 27.81"/>
      <rect width="28.93" height="24.83"/>
      <rect x="99.76" width="28.93" height="24.83"/>
      <polygon points="71.82 0 71.82 12.91 85.79 12.91 85.79 24.83 42.89 24.83 42.89 12.91 56.86 12.91 56.86 0 71.82 0"/>
    </svg>
  )
}

/** Render the product name beside its separately slotted mark. */
export function OfficialBrandName() {
  return <span>Wish Code</span>
}
