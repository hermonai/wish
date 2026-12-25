import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const read = (name: string): string => readFileSync(new URL(`../src/styles/${name}.css`, import.meta.url), 'utf8')
const edition = read('edition')

it('rebinds its aliases at the specificity of the platform dark block', () => {
  expect(edition).toContain('body,\nbody[data-ds-dark-theme],\nbody [data-dsh-rail] {\n  --dsw-alias-bg-base:')
})

it('rebinds only aliases that the platform sheet defines', () => {
  const platform = read('design-platform')
  const bound = [...edition.matchAll(/^ {2}(--dsw-(?:alias|specific)-[\w-]+):/gm)].map(match => match[1]!)
  expect(bound.length).toBeGreaterThan(50)
  expect([...new Set(bound)].filter(name => !platform.includes(`${name}:`))).toEqual([])
})

it('keeps the attention and success colours independent of an edition accent', () => {
  const fixed = [...edition.matchAll(/--dsh-edition-(?:need|done)[\w-]*: ([^;]+);/g)].map(match => match[1]!)
  expect(fixed).toHaveLength(10)
  for (const value of fixed) expect(value).toMatch(/^#[0-9a-f]{6}$/)
})

it('shows no fixed platform blue in selections, notices and page artwork', () => {
  for (const name of ['--dsw-alias-bg-document-selection', '--dsw-alias-toast-action']) {
    expect(new RegExp(`${name}: [^;]*--dsh-(?:edition|brand)-accent`).test(edition), name).toBe(true)
  }
  const sources = ['../../ui-primitives/src/client/guide-artwork.tsx', '../../ui-attachment/src/DropOverlay.tsx']
  for (const path of sources) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8')
    expect(/#(?:539CFA|679EFE|3964FE|9CE5ED)/i.test(source), path).toBe(false)
  }
})
