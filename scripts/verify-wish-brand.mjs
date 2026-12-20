/** Verify Wish identity at the source entry points shared by installed clients. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolveDesktopLocale } from '../apps/desktop/src/locale.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const manifest = JSON.parse(read('apps/web/public/manifest.webmanifest'))
assert.equal(manifest.name, 'Hermon Wish')
assert.equal(manifest.short_name, 'Wish')
const cli = JSON.parse(read('apps/cli/package.json'))
for (const command of ['wish', 'dsh']) assert.ok(cli.bin[command], command)
for (const [file, required] of [
  ['apps/web/index.html', '<title>Hermon Wish</title>'],
  ['apps/cli/src/args.ts', 'Wish'],
  ['packages/core/system-prompt/src/index.ts', 'You are Wish'],
  ['apps/desktop/scripts/electron-builder-config.mjs', "productName: 'Wish'"],
]) {
  const source = read(file)
  assert.ok(source.includes(required), file + ' is missing ' + required)
  assert.doesNotMatch(source, /DeepSeek Harness|discord\.gg|deepseek-harness\.github\.io/, file)
}
for (const region of ['en-US', 'zh-CN', 'ja-JP', 'es-ES', 'fr-FR', 'de-DE', 'ru-RU', 'pt-BR']) {
  const { id, messages } = resolveDesktopLocale(region)
  assert.equal(id, region === 'zh-CN' ? region : region.slice(0, 2), region)
  for (const key of ['aboutProduct', 'welcomeTitle']) assert.equal(messages[key], 'Wish', region + ' ' + key)
  assert.doesNotMatch(JSON.stringify(messages), /DeepSeek Harness|\bHarness\b/, region)
  const installer = JSON.parse(read('apps/desktop/installer/locales/' + region.replace('-', '_') + '.json'))
  assert.ok(installer.strings.INSTALLER_LAUNCH_FAILED.includes('Wish'), region)
}
console.log('Wish identity verified across CLI, prompt, Web, desktop and eight installer locales.')
