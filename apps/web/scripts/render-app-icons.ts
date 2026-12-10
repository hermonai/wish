import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertNever } from '@deepseek-ai/dsh-util-values'

/** Vector source owned by the desktop application. */
export const TILE_SOURCE = fileURLToPath(new URL('../../desktop/resources/icon.svg', import.meta.url))

/** Directory the generated PNGs are committed to. */
export const ICON_OUTPUT_DIRECTORY = fileURLToPath(new URL('../public/', import.meta.url))

/** Tile edge in source units; every render density is expressed against it. */
const TILE_EDGE = 1024

/** Density at which the source's own 1:1 scale renders. */
const SOURCE_DENSITY = 72

/** Samples per output pixel along each axis before reduction. */
const RENDER_SCALE = 4

/** Scale applied to the centered wordmark on masked launchers. */
export const MASKABLE_ARTWORK_SCALE = 0.82

/** Radius a platform mask is guaranteed to show, as a fraction of the icon edge. */
export const MASKABLE_SAFE_RADIUS_RATIO = 0.4

/** One committed install icon: the manifest or link member it serves and its edge in pixels. */
export interface AppIconVariant {
  /** File name inside `public/`. */
  readonly file: string
  /** Square edge in pixels. */
  readonly size: number
  /** Target rendering; `tile` is an opaque square for system masking. */
  readonly kind: 'rounded' | 'tile' | 'maskable'
}

/**
 * Install icons the Web application ships. Chrome requires the 192px and 512px
 * raster pair to offer installation. Platforms that apply their own masks
 * receive a separate opaque maskable icon; Safari prefers the linked Apple touch icon.
 */
export const APP_ICON_VARIANTS: readonly AppIconVariant[] = [
  { file: 'icon-192.png', size: 192, kind: 'rounded' },
  { file: 'icon-512.png', size: 512, kind: 'rounded' },
  { file: 'icon-maskable-512.png', size: 512, kind: 'maskable' },
  { file: 'apple-touch-icon.png', size: 180, kind: 'tile' },
]

/**
 * Extend the source gradient into the corners for platforms that apply their own mask.
 * @param source - Wish Code application tile SVG.
 * @returns a square, opaque tile.
 */
export function tileDocument(source: string): string {
  const corners = 'rx="230" ry="230"'
  if (!source.includes(corners)) throw new Error('app icons: expected the rounded Wish Code tile')
  return source.replace(corners, '')
}

/**
 * Preserve the source gradient and rounded corners for generic install icons.
 * @param source - Wish Code application tile SVG.
 * @returns the original rounded tile.
 */
export function roundedDocument(source: string): string {
  return source
}

/**
 * Scale the mark around the tile center to give platform masks extra clearance.
 * @param source - Wish Code application tile SVG.
 * @returns an opaque tile with a centered mark.
 */
export function maskableDocument(source: string): string {
  const tile = tileDocument(source)
  const artwork = '<g transform='
  if (!tile.includes(artwork)) throw new Error('app icons: expected the Wish Code artwork')
  return tile.replace(artwork, `<g transform="translate(512 512) scale(${MASKABLE_ARTWORK_SCALE}) translate(-512 -512)"><g transform=`)
    .replace('</svg>', '</g></svg>')
}

/**
 * Rasterize one rewritten document at a square edge.
 * @param document - output of {@link tileDocument}, {@link roundedDocument} or {@link maskableDocument}.
 * @param size - square edge in pixels.
 * @returns the PNG bytes.
 */
async function renderPng(document: string, size: number): Promise<Buffer> {
  const { default: sharp } = await import('sharp')
  const renderSize = Math.max(TILE_EDGE, size * RENDER_SCALE)
  // A separate raster preserves the source's filters at full resolution and
  // prevents SVG resize optimizations from bypassing the downsampling step.
  const raster = await sharp(Buffer.from(document), { density: SOURCE_DENSITY * renderSize / TILE_EDGE })
    .png()
    .toBuffer()
  return sharp(raster)
    .resize(size, size, { kernel: 'lanczos3' })
    .png()
    .toBuffer()
}

function documentForVariant(source: string, kind: AppIconVariant['kind']): string {
  switch (kind) {
    case 'rounded': return roundedDocument(source)
    case 'tile': return tileDocument(source)
    case 'maskable': return maskableDocument(source)
    default: return assertNever(kind)
  }
}

/**
 * Render every install icon from the tile source.
 * @param source - complete `icon.svg` document.
 * @returns one PNG per {@link APP_ICON_VARIANTS} entry, in declaration order.
 */
export async function renderAppIcons(source: string): Promise<readonly { variant: AppIconVariant; png: Buffer }[]> {
  return Promise.all(APP_ICON_VARIANTS.map(async variant => ({
    variant,
    png: await renderPng(
      documentForVariant(source, variant.kind),
      variant.size,
    ),
  })))
}

async function main(): Promise<void> {
  const icons = await renderAppIcons(await readFile(TILE_SOURCE, 'utf8'))
  await Promise.all(icons.map(async ({ variant, png }) => {
    await writeFile(resolve(ICON_OUTPUT_DIRECTORY, variant.file), png)
  }))
  console.info(`app icons: wrote ${icons.map(icon => icon.variant.file).join(', ')} to ${ICON_OUTPUT_DIRECTORY}`)
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) await main()
