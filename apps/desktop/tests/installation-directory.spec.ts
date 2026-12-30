import { describe, expect, it } from 'vitest'
import { installationDirectoryEnvironment } from '../src/installation-directory.ts'

describe('Desktop installation directory', () => {
  it('names the executable directory of the installed Windows application', () => {
    expect(installationDirectoryEnvironment('win32', true, 'D:\\Wish\\Wish.exe'))
      .toEqual({ WISH_DESKTOP_INSTALLATION_DIRECTORY: 'D:\\Wish' })
  })

  it.each([
    ['a Windows development run', 'win32', false, 'C:\\repo\\node_modules\\electron\\dist\\electron.exe'],
    ['the installed macOS application', 'darwin', true, '/Applications/Wish.app/Contents/MacOS/Wish'],
    ['the installed Linux application', 'linux', true, '/opt/Wish/deepseek-harness'],
  ] as const)('names no directory for %s', (_case, platform, packaged, executable) => {
    expect(installationDirectoryEnvironment(platform, packaged, executable)).toEqual({})
  })
})
