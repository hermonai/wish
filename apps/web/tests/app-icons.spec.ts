/** Committed install icon dimensions and the generator's SVG crop and safe-zone scale. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  APP_ICON_VARIANTS, ICON_OUTPUT_DIRECTORY, MASKABLE_ARTWORK_SCALE, TILE_SOURCE,
  maskableDocument, roundedDocument, tileDocument,
} from '../scripts/render-app-icons.ts'
import { pngSize } from './png-size.ts'

describe('web install icons', () => {
  it('ships every declared variant at its declared edge', async () => {
    for (const variant of APP_ICON_VARIANTS) {
      expect(pngSize(await readFile(join(ICON_OUTPUT_DIRECTORY, variant.file))))
        .toEqual([variant.size, variant.size])
    }
  })

  it('preserves the rounded source, extending the gradient to the corners for platform masks', async () => {
    const source = await readFile(TILE_SOURCE, 'utf8')
    expect(roundedDocument(source)).toBe(source)
    expect(tileDocument(source)).not.toContain('rx="230"')
    expect(maskableDocument(source)).toContain(`scale(${MASKABLE_ARTWORK_SCALE})`)
    expect(() => tileDocument('<svg/>')).toThrow(/rounded Wish Code tile/)
    expect(() => maskableDocument(source.replace('<g transform=', '<g data-transform='))).toThrow(/artwork/)
  })

  it('rejects non-PNG bytes and incomplete image headers', () => {
    expect(() => pngSize(Buffer.from('<svg/>'))).toThrow(/PNG IHDR/)
    expect(() => pngSize(Buffer.alloc(33))).toThrow(/PNG IHDR/)
  })

})
