/**
 * Read a `brand/1` package: names, colours and pictures of an edition of Wish, without code or permissions.
 * The rules and their test cases are published in the `brand` folder of https://github.com/hermonai/specs.
 */
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { extname, join, sep } from 'node:path'
import { HarnessError } from '@deepseek-ai/dsh-error'
import type { ProductBrand } from '@deepseek-ai/dsh-host-webserver/types'

/** The first rule that a refused package breaks. */
export type BrandFault = 'schema' | 'language' | 'files' | 'contrast' | 'file'

/** A refused package. No part of it is used. */
export class BrandError extends HarnessError {
  declare readonly code: BrandFault
}

type Words = Record<string, string>
type Pair = Record<'light' | 'dark', string>
type Fields = Record<string, unknown>

/** The fields that Wish itself shows. The industry desk reads the others. */
export interface BrandPackage {
  id: string
  lang: string
  names: Words
  short?: Words
  mark: string
  icons?: Record<keyof typeof ICON_PIXELS, string>
  accent: Pair
  surface?: Pair
  ground?: Pair
  ink?: Pair
  working?: Words
  release?: 'preview' | 'stable'
  files: Record<string, string>
}

/** A checked package with the bytes of its pictures. */
export interface LoadedBrand {
  brand: BrandPackage
  pictures: ReadonlyMap<string, Uint8Array<ArrayBuffer>>
}

/** Width and height of each icon, fixed by brand/1. */
export const ICON_PIXELS = { touch: 180, small: 192, large: 512, maskable: 512 } as const

const MAX_FILE_BYTES = 512 * 1024
const RESERVED_IDS = ['wish', 'wish-pro', 'glide', 'glider', 'local']
const LANGUAGE = /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-[A-Z]{2})?$/
const LINK = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(\/[A-Za-z0-9._~/-]*)?$/
/** Buttons and text keep Wish's own label colours. */
const BUTTON_LABEL: Pair = { light: '#ffffff', dark: '#151517' }
const TEXT: Pair = { light: '#151517', dark: '#ffffff' }
/** The attention colour of the theme's edition.css, the same in every edition. */
const WARNING: Pair = { light: '#b0360a', dark: '#ffa377' }

function refuse(code: BrandFault, why: string): never {
  throw new BrandError(`brand: ${why}`, code)
}

function matches(value: unknown, pattern: RegExp, name: string): string {
  return typeof value === 'string' && pattern.test(value) ? value : refuse('schema', `${name} is not valid`)
}

function oneOf(value: unknown, allowed: readonly string[], name: string): void {
  if (typeof value !== 'string' || !allowed.includes(value)) refuse('schema', `${name} is not known`)
}

/** An object with every required field and no unknown one. */
function fields(value: unknown, name: string, required: readonly string[], optional: readonly string[] = []): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return refuse('schema', `${name} is not an object`)
  for (const key of required) if (!Object.hasOwn(value, key)) refuse('schema', `${name}.${key} is missing`)
  for (const key of Object.keys(value)) {
    if (!required.includes(key) && !optional.includes(key)) refuse('schema', `${name}.${key} is not allowed`)
  }
  return value as Fields
}

/** One visible line. Markup, prompt variables and invisible characters are refused. */
function line(value: unknown, max: number, name: string): void {
  if (typeof value !== 'string' || value.trim() === '' || Array.from(value).length > max || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>{}]/u.test(value)) {
    refuse('schema', `${name} is not one short line of text`)
  }
}

function luminance(colour: string): number {
  const [red, green, blue] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(colour.slice(at, at + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(one: string, other: string): number {
  const [low, high] = [luminance(one), luminance(other)].sort((a, b) => a - b) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

/**
 * Check the fields of a package without reading its files.
 * @param value - parsed `brand.json`.
 * @returns the same value, typed.
 * @throws {@link BrandError} naming the broken rule.
 */
export function checkBrand(value: unknown): BrandPackage {
  const brand = fields(value, 'brand', ['schema', 'id', 'version', 'lang', 'names', 'mark', 'accent', 'assistant', 'files'],
    ['short', 'icons', 'surface', 'ground', 'ink', 'font', 'working', 'glide', 'release', 'samples', 'support', 'links'])
  const texts: [Fields, string][] = []
  const words = (text: unknown, max: number, name: string): void => {
    const table = fields(text, name, [], typeof text === 'object' && text !== null ? Object.keys(text).filter(key => LANGUAGE.test(key)) : [])
    if (Object.keys(table).length === 0) refuse('schema', `${name} is empty`)
    for (const [language, content] of Object.entries(table)) line(content, max, `${name}.${language}`)
    texts.push([table, name])
  }
  const colours = (pair: unknown, name: string): Pair => {
    const { light, dark } = fields(pair, name, ['light', 'dark'])
    return { light: matches(light, /^#[0-9a-f]{6}$/, `${name}.light`), dark: matches(dark, /^#[0-9a-f]{6}$/, `${name}.dark`) }
  }
  const file = (name: unknown, kinds: string, field: string): string =>
    matches(name, new RegExp(`^[a-z0-9][a-z0-9._-]*\\.(${kinds})$`), field)

  oneOf(brand.schema, ['brand/1'], 'schema')
  if (RESERVED_IDS.includes(matches(brand.id, /^[a-z][a-z0-9-]{1,30}$/, 'id'))) refuse('schema', 'id belongs to a base product')
  matches(brand.version, /^\d+\.\d+\.\d+$/, 'version')
  const lang = matches(brand.lang, LANGUAGE, 'lang')
  words(brand.names, 24, 'names')
  if (brand.short !== undefined) words(brand.short, 12, 'short')
  const used = [file(brand.mark, 'svg|png|webp', 'mark')]
  if (brand.icons !== undefined) {
    const icons = fields(brand.icons, 'icons', Object.keys(ICON_PIXELS))
    for (const [size, name] of Object.entries(icons)) used.push(file(name, 'png', `icons.${size}`))
  }
  const accent = colours(brand.accent, 'accent')
  const surface = brand.surface === undefined ? undefined : colours(brand.surface, 'surface')
  const ground = brand.ground === undefined ? undefined : colours(brand.ground, 'ground')
  const ink = brand.ink === undefined ? undefined : colours(brand.ink, 'ink')
  if (brand.font !== undefined) {
    const font = fields(brand.font, 'font', ['file', 'licence'])
    used.push(file(font.file, 'woff2', 'font.file'))
    matches(font.licence, /^[A-Za-z0-9][A-Za-z0-9.+-]{0,63}$/, 'font.licence')
  }
  const assistant = fields(brand.assistant, 'assistant', ['names', 'greeting', 'tone'])
  words(assistant.names, 24, 'assistant.names')
  words(assistant.greeting, 60, 'assistant.greeting')
  oneOf(assistant.tone, ['plain', 'formal', 'friendly'], 'assistant.tone')
  if (brand.working !== undefined) words(brand.working, 24, 'working')
  if (brand.glide !== undefined) words(fields(brand.glide, 'glide', ['names']).names, 24, 'glide.names')
  if (brand.release !== undefined) oneOf(brand.release, ['preview', 'stable'], 'release')
  if (brand.samples !== undefined) {
    if (!Array.isArray(brand.samples) || brand.samples.length > 6) refuse('schema', 'samples is not a list of at most 6')
    for (const [at, sample] of (brand.samples as unknown[]).entries()) words(sample, 60, `samples.${String(at)}`)
  }
  if (brand.support !== undefined) line(brand.support, 120, 'support')
  if (brand.links !== undefined) {
    const links = Object.entries(fields(brand.links, 'links', [], ['help', 'terms', 'privacy']))
    if (links.length === 0) refuse('schema', 'links is empty')
    for (const [name, link] of links) if (matches(link, LINK, `links.${name}`).length > 200) refuse('schema', `links.${name} is too long`)
  }
  const listed = fields(brand.files, 'files', [], Object.keys(brand.files as object))
  for (const [name, digest] of Object.entries(listed)) {
    file(name, 'svg|png|webp|woff2', `files.${name}`)
    matches(digest, /^[0-9a-f]{64}$/, `files.${name}`)
  }

  for (const [table, name] of texts) if (!Object.hasOwn(table, lang)) refuse('language', `${name} has no text in ${lang}`)
  for (const name of used) if (!Object.hasOwn(listed, name)) refuse('files', `${name} has no digest`)
  for (const name of Object.keys(listed)) if (!used.includes(name)) refuse('files', `nothing uses ${name}`)
  for (const mode of ['light', 'dark'] as const) {
    if (contrast(accent[mode], BUTTON_LABEL[mode]) < 4.5) refuse('contrast', `accent.${mode} is too hard to read`)
    if (surface !== undefined && contrast(surface[mode], TEXT[mode]) < 7) refuse('contrast', `surface.${mode} is too hard to read`)
    const base = ground?.[mode] ?? BUTTON_LABEL[mode]
    if (contrast(base, ink?.[mode] ?? TEXT[mode]) < 10) refuse('contrast', `text is too hard to read on ground.${mode}`)
    if (contrast(base, accent[mode]) < 4) refuse('contrast', `accent.${mode} is too hard to read on ground.${mode}`)
    if (contrast(base, WARNING[mode]) < 4.5) refuse('contrast', `a warning is too hard to read on ground.${mode}`)
  }
  return value as BrandPackage
}

/**
 * Read a package folder. Every listed file must be inside it and match its digest.
 * @param folder - folder with `brand.json`.
 * @returns the checked fields and pictures.
 * @throws {@link BrandError} when any rule is broken or a file cannot be read.
 */
export function readBrand(folder: string): LoadedBrand {
  const load = (name: string): Buffer<ArrayBuffer> => {
    let bytes: Buffer<ArrayBuffer> | undefined
    try {
      const root = realpathSync(folder)
      const path = realpathSync(join(root, name))
      if (path.startsWith(root + sep) && statSync(path).size <= MAX_FILE_BYTES) bytes = readFileSync(path)
    } catch (cause) {
      throw new BrandError(`brand: ${name} cannot be read`, 'file', { cause })
    }
    return bytes ?? refuse('file', `${name} is outside the package or too large`)
  }
  let value: unknown
  const text = load('brand.json').toString('utf8')
  try {
    value = JSON.parse(text)
  } catch (cause) {
    throw new BrandError('brand: brand.json is not JSON', 'schema', { cause })
  }
  const brand = checkBrand(value)
  const pictures = new Map<string, Buffer<ArrayBuffer>>()
  for (const [name, digest] of Object.entries(brand.files)) {
    const bytes = load(name)
    if (createHash('sha256').update(bytes).digest('hex') !== digest) refuse('file', `${name} was changed`)
    pictures.set(name, bytes)
  }
  for (const [size, name] of Object.entries(brand.icons ?? {})) {
    const pixels = ICON_PIXELS[size as keyof typeof ICON_PIXELS]
    const bytes = pictures.get(name)
    // A PNG states its width and height in its first 24 bytes.
    if (bytes === undefined || bytes.length < 24 || bytes.toString('latin1', 1, 4) !== 'PNG'
      || bytes.readUInt32BE(16) !== pixels || bytes.readUInt32BE(20) !== pixels) {
      refuse('file', `icons.${size} is not a PNG of ${String(pixels)} by ${String(pixels)}`)
    }
  }
  return { brand, pictures }
}

/** Add each text under its primary language, so that `zh-CN` finds `zh-Hans`. */
function byPrimaryLanguage(words: Words): Words {
  const table: Words = {}
  for (const [language, text] of Object.entries(words)) table[language.split('-')[0] as string] ??= text
  return { ...table, ...words }
}

/**
 * Select the fields that the browser shows.
 * @param brand - checked package.
 * @returns the browser's copy, with the mark as a page-relative address.
 */
export function browserBrand(brand: BrandPackage): ProductBrand {
  const surface = brand.surface ?? brand.ground
  return {
    id: brand.id,
    lang: brand.lang,
    names: byPrimaryLanguage(brand.names),
    ...brand.working === undefined ? {} : { working: byPrimaryLanguage(brand.working) },
    ...surface === undefined ? {} : { surface },
    mark: brandAddress(brand.mark),
    release: brand.release ?? 'preview',
  }
}

/**
 * Write the edition's colours for the page head. The theme derives everything else from them.
 * @param brand - checked package.
 * @returns one style rule.
 */
export function brandStyle(brand: BrandPackage): string {
  const colours = Object.entries({ accent: brand.accent, ground: brand.ground, ink: brand.ink })
    .flatMap(([name, pair]) => pair === undefined ? [] : [`--dsh-brand-${name}-light:${pair.light}`, `--dsh-brand-${name}-dark:${pair.dark}`])
  // On a ground of its own, an accent used as text and the quietest labels get nearer to the ink, and
  // tags lie on white in light mode, so that a warning stays readable.
  if (brand.ground !== undefined) colours.push('--dsh-brand-accent-as-text:78%', '--dsh-brand-caption-strength:64%', '--dsh-brand-tag-light:#ffffff')
  return `:root{${colours.join(';')}}`
}

/** Page-relative address of one picture. */
function brandAddress(name: string): string {
  return `brand/${name}`
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
}

/**
 * Put the name and icons of the brand in the page head, before any script runs.
 * @param html - rendered index.html.
 * @param brand - checked package.
 * @returns the page without Wish's title and icons.
 */
export function brandIndex(html: string, brand: BrandPackage): string {
  const name = escapeHtml(brand.names[brand.lang] as string)
  const short = escapeHtml((brand.short ?? brand.names)[brand.lang] as string)
  const touch = brand.icons === undefined ? '' : `<link rel="apple-touch-icon" href="${brandAddress(brand.icons.touch)}">`
  const head = `<title>${name}</title><meta name="apple-mobile-web-app-title" content="${short}">`
    + `<link rel="icon" href="${brandAddress(brand.mark)}">${touch}`
  return html
    .replace(/<link\b[^>]*\brel="(?:icon|apple-touch-icon)"[^>]*>\s*/gi, '')
    .replace(/<meta\b[^>]*\bname="apple-mobile-web-app-title"[^>]*>\s*/gi, '')
    .replace(/<title>[^<]*<\/title>/i, () => head)
}

/**
 * Build the app manifest that an installed edition uses.
 * @param brand - checked package.
 * @returns manifest fields; without brand icons it has none, rather than Wish's.
 */
export function brandManifest(brand: BrandPackage): object {
  const surface = (brand.surface ?? brand.ground)?.light ?? '#ffffff'
  const icon = (name: string, pixels: number, purpose: string): object =>
    ({ src: brandAddress(name), sizes: `${String(pixels)}x${String(pixels)}`, type: 'image/png', purpose })
  return {
    name: brand.names[brand.lang],
    short_name: (brand.short ?? brand.names)[brand.lang],
    lang: brand.lang,
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: surface,
    theme_color: surface,
    ...brand.icons === undefined ? {} : {
      icons: [
        icon(brand.icons.small, ICON_PIXELS.small, 'any'),
        icon(brand.icons.large, ICON_PIXELS.large, 'any'),
        icon(brand.icons.maskable, ICON_PIXELS.maskable, 'maskable'),
      ],
    },
  }
}

const PICTURE_TYPES: Record<string, string> = { '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }

/**
 * Answer one brand picture.
 * @param name - file name in the package.
 * @param bytes - checked content.
 * @returns a response in which an SVG that is opened on its own runs no script.
 */
export function pictureResponse(name: string, bytes: Uint8Array<ArrayBuffer>): Response {
  return new Response(bytes, {
    headers: {
      'content-type': PICTURE_TYPES[extname(name)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'x-content-type-options': 'nosniff',
    },
  })
}
