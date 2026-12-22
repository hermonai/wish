/** Wish artwork for the shipped Web and Desktop layouts. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { OfficialBrandMark, OfficialBrandName } from './Brand.tsx'

/** Service that supplies the host's named UI slots. */
export const inject = ['slots']

/**
 * Fill the sidebar and conversation marks. Local builds retain their version label.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.slots.inject('conversation.hero.brand.mark', () =>
    ctx.slots.register({ name: 'conversation.hero.brand.mark' }, OfficialBrandMark))
  ctx.slots.inject('sidebar.brand.mark', () =>
    ctx.slots.register({ name: 'sidebar.brand.mark' }, OfficialBrandMark))
  // A branded edition keeps the sidebar's own name, which the locale plugin takes from the brand.
  if (process.env.WISH_CLIENT_BUILD_PROFILE === 'official' && !('__WISH_BRAND__' in globalThis)) {
    ctx.slots.inject('sidebar.brand.name', () =>
      ctx.slots.register({ name: 'sidebar.brand.name' }, OfficialBrandName))
  }
}
