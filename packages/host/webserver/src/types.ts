/**
 * Browser-safe index-injection vocabulary shared by the Host renderer and
 * Client boot loaders.
 *
 * @module @deepseek-ai/dsh-host-webserver/types
 */

/** Document region a rendered row lands in: after the opening head or body tag. */
export type IndexInjectionPlacement = 'head' | 'body'

/** One structured index injection row. */
export type IndexInjection =
  /** Assign a JSON-serializable value to a `globalThis` property, ahead of later script rows. */
  | { kind: 'global'; name: string; value: unknown }
  /** Inline classic script. `text` must not contain `</script`, which would close the element early. */
  | { kind: 'script'; placement: IndexInjectionPlacement; text: string }
  /**
   * External classic script, executed in table order: a parser-blocking tag
   * when served, an awaited fetch-and-execute in the worker form (whose
   * loader resolves worker-only references such as `plugins/...`).
   */
  | { kind: 'script-src'; placement: IndexInjectionPlacement; src: string }
  /** Advisory preload for an external classic script; static workers may ignore it. */
  | { kind: 'script-preload'; src: string }
  /** A `<style>` element in the head. `text` must not contain `</style`, which would close the element early. */
  | { kind: 'style'; text: string }
  /** Raw markup fragment. */
  | { kind: 'html'; placement: IndexInjectionPlacement; html: string }

/**
 * Name and look of a branded edition, as the `__WISH_BRAND__` global of the page. Texts are keyed by language tag
 * and by primary language; `lang` is always present.
 */
export interface ProductBrand {
  id: string
  lang: string
  names: Record<string, string>
  /** Label while the assistant works; Wish adds the time. */
  working?: Record<string, string>
  /** Background of the loading screen. */
  surface?: { light: string; dark: string }
  /** Page-relative address of the mark. */
  mark: string
  /** A preview shows the preview notice; its wording is Wish's. */
  release: 'preview' | 'stable'
}
