/** Texts of a branded edition, placed in the shared vocabulary. */
import type { CommonKey } from '../locales/index.ts'

/** The part of the page's `__WISH_BRAND__` global that holds texts, keyed by primary language. */
export interface BrandTexts {
  readonly lang: string
  readonly names: Readonly<Record<string, string>>
  readonly working?: Readonly<Record<string, string>>
}

/**
 * Replace the product name and the working label. A language that the brand lacks uses the brand's default language.
 * @param brand - browser copy of the brand, absent in plain Wish.
 * @param language - language of the dictionary.
 * @param texts - Wish's own dictionary.
 * @returns the dictionary to register.
 */
export function brandTexts(
  brand: BrandTexts | undefined, language: string, texts: Record<CommonKey, string>,
): Record<CommonKey, string> {
  if (brand === undefined) return texts
  const pick = (words: Readonly<Record<string, string>>): string => (words[language] ?? words[brand.lang]) as string
  const working = brand.working === undefined ? undefined : pick(brand.working)
  return {
    ...texts,
    'brand.localBuild': pick(brand.names),
    ...working === undefined ? {} : { 'brand.working': working, 'brand.workingFor': `${working} {duration} ···` },
  }
}
