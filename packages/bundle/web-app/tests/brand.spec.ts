/** brand/1 test cases from hermonai/specs, package files, and the pages that show a brand. */
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, onTestFinished } from 'vitest'
import { BrandError, brandIndex, brandManifest, brandStyle, browserBrand, checkBrand, ICON_PIXELS, pictureResponse, readBrand } from '../src/brand.ts'

interface Vectors {
  accepted: Record<'smallest' | 'full', Record<string, unknown>>
  refused: { name: string; path: string[]; value: unknown; code: string }[]
}
const vectors = JSON.parse(readFileSync(new URL('./fixtures/brand/brand-1.vectors.json', import.meta.url), 'utf8')) as Vectors

/** The rule that a refused package breaks, or `accepted`. */
function verdict(run: () => unknown): string {
  try {
    run()
    return 'accepted'
  } catch (error) {
    if (error instanceof BrandError) return error.code
    throw error
  }
}

function changed(path: string[], value: unknown): unknown {
  const brand = structuredClone(vectors.accepted.full)
  const last = path.at(-1) as string
  const owner = path.slice(0, -1).reduce((at, key) => at[key] as Record<string, unknown>, brand)
  if (value === null) Reflect.deleteProperty(owner, last)
  else owner[last] = value
  return brand
}

function png(pixels: number): Buffer {
  const bytes = Buffer.alloc(24)
  bytes.write('\x89PNG', 0, 'latin1')
  bytes.writeUInt32BE(pixels, 16)
  bytes.writeUInt32BE(pixels, 20)
  return bytes
}

/** Write the full accepted package with real files; `edit` changes a file after the digests are taken. */
function folder(files: Record<string, Buffer> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'wish-brand-'))
  onTestFinished(() => { rmSync(root, { recursive: true }) })
  const brand = structuredClone(vectors.accepted.full) as { files: Record<string, string>; icons: Record<string, string> }
  const contents: Record<string, Buffer> = {}
  for (const name of Object.keys(brand.files)) contents[name] = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')
  for (const [size, name] of Object.entries(brand.icons)) contents[name] = png(ICON_PIXELS[size as keyof typeof ICON_PIXELS])
  Object.assign(contents, files)
  for (const [name, bytes] of Object.entries(contents)) {
    writeFileSync(join(root, name), bytes)
    brand.files[name] = createHash('sha256').update(bytes).digest('hex')
  }
  writeFileSync(join(root, 'brand.json'), JSON.stringify(brand))
  return root
}

describe('brand/1 test cases', () => {
  it.each(Object.entries(vectors.accepted))('accepts the %s package', (_name, brand) => {
    expect(checkBrand(brand)).toBe(brand)
  })

  it.each(vectors.refused)('refuses $name', ({ path, value, code }) => {
    expect(verdict(() => checkBrand(changed(path, value)))).toBe(code)
  })

  it.each([
    [['names'], {}], [['names', 'English'], 'x'], [['names'], []], [['names', 'en'], '  '], [['samples'], Array(7).fill({ en: 'x' })],
    [['links'], {}], [['links', 'help'], `https://example.com/${'a'.repeat(200)}`], [['accent', 'light'], 'red'], [['files'], 'mark.svg'],
  ])('refuses %j set to an unusable value', (path, value) => {
    expect(verdict(() => checkBrand(changed(path, value)))).toBe('schema')
  })
})

describe('package folder', () => {
  it('reads every listed file', () => {
    expect([...readBrand(folder()).pictures.keys()].sort()).toEqual(Object.keys(vectors.accepted.full.files as object).sort())
  })

  it('refuses a changed, missing, large, linked or wrongly sized file', () => {
    const edited = folder()
    writeFileSync(join(edited, 'mark.svg'), '<svg/>')
    expect(verdict(() => readBrand(edited))).toBe('file')

    const missing = folder()
    rmSync(join(missing, 'mark.svg'))
    expect(verdict(() => readBrand(missing))).toBe('file')

    expect(verdict(() => readBrand(folder({ 'mark.svg': Buffer.alloc(512 * 1024 + 1) })))).toBe('file')
    expect(verdict(() => readBrand(folder({ 'touch.png': png(181) })))).toBe('file')

    const linked = folder()
    const outside = join(folder(), 'mark.svg')
    rmSync(join(linked, 'mark.svg'))
    symlinkSync(outside, join(linked, 'mark.svg'))
    expect(verdict(() => readBrand(linked))).toBe('file')
  })

  it('refuses text that is not JSON', () => {
    const root = folder()
    writeFileSync(join(root, 'brand.json'), '{')
    expect(verdict(() => readBrand(root))).toBe('schema')
    mkdirSync(join(root, 'empty'))
    expect(verdict(() => readBrand(join(root, 'empty')))).toBe('file')
  })
})

describe('what Wish shows', () => {
  const wish = '<head><link rel="apple-touch-icon" href="./apple-touch-icon.png" />\n<meta name="apple-mobile-web-app-title" content="Hermon Wish" />\n'
    + '<link rel="icon" type="image/svg+xml" href="./favicon.svg" media="(prefers-color-scheme: light)" /><title>Hermon Wish</title></head>'

  it('names the page and its icons', () => {
    const html = brandIndex(wish, checkBrand({ ...vectors.accepted.full, names: { en: 'A & "B" $&' } }))
    expect(html).toContain('<title>A &amp; &quot;B&quot; $&amp;</title>')
    expect(html).toContain('<link rel="apple-touch-icon" href="brand/')
    expect(html).not.toMatch(/Hermon Wish|favicon|\.\/apple-touch-icon/)
  })

  it('leaves out icons that the brand lacks', () => {
    const smallest = checkBrand(vectors.accepted.smallest)
    expect(brandIndex(wish, smallest)).not.toContain('apple-touch-icon')
    expect(brandManifest(smallest)).toMatchObject({ name: 'Example', short_name: 'Example', background_color: '#ffffff' })
    expect(brandManifest(smallest)).not.toHaveProperty('icons')
    expect(brandManifest(checkBrand(vectors.accepted.full))).toHaveProperty('icons.length', 3)
  })

  it('gives the theme a ground and an ink only when the brand has them', () => {
    const { full, smallest } = vectors.accepted
    expect(brandStyle(checkBrand(smallest)))
      .toMatch(/^:root\{--dsh-brand-accent-light:#[0-9a-f]{6};--dsh-brand-accent-dark:#[0-9a-f]{6}\}$/)
    expect(brandStyle(checkBrand(full)))
      .toContain('--dsh-brand-ground-light:#eef2ec;--dsh-brand-ground-dark:#1a1f1c;--dsh-brand-ink-light:#16201b;--dsh-brand-ink-dark:#f0f4f1')
    const brand = checkBrand(changed(['surface'], null))
    expect([browserBrand(brand).surface, brandManifest(brand)]).toMatchObject([full.ground, { background_color: '#eef2ec' }])
  })

  it('is a preview unless the brand says that it is stable', () => {
    expect(browserBrand(checkBrand(vectors.accepted.smallest)).release).toBe('preview')
    expect(browserBrand(checkBrand(changed(['release'], 'stable'))).release).toBe('stable')
  })

  it('finds a text by its primary language', () => {
    const { names } = browserBrand(checkBrand(changed(['names'], { 'en': 'Farm', 'zh-Hans': '农场', 'zh-Hant': '農場' })))
    expect(names).toMatchObject({ zh: '农场', en: 'Farm' })
  })

  it('gives an SVG no right to run scripts', () => {
    expect(pictureResponse('mark.svg', new Uint8Array()).headers.get('content-security-policy')).toMatch(/default-src 'none'.*sandbox/)
  })
})
