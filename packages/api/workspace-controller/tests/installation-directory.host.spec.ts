import { describe, expect, it } from 'vitest'
import { insideInstallationDirectory, validateInstallationDirectory } from '../src/installation-directory.ts'

describe('installation directory', () => {
  it.each([
    ['the directory itself', 'D:\\Wish', true],
    ['the directory with a trailing separator', 'D:\\Wish\\', true],
    ['a child', 'D:\\Wish\\workspace', true],
    ['a nested child spelled in another letter case', 'd:\\deepseek harness\\Projects\\Demo', true],
    ['a child whose name starts with two dots', 'D:\\Wish\\..cache', true],
    ['a sibling whose name starts with the directory name', 'D:\\Wish Projects\\demo', false],
    ['the parent', 'D:\\', false],
    ['a path that leaves the directory again', 'D:\\Wish\\..\\projects', false],
    ['another drive', 'E:\\Wish\\workspace', false],
    ['a network share', '\\\\server\\share\\Wish', false],
    ['a path that is not absolute', 'Wish\\workspace', false],
  ] as const)('judges %s by Windows path rules', (_case, path, inside) => {
    expect(insideInstallationDirectory(path, 'D:\\Wish')).toBe(inside)
  })

  it('accepts only a fully qualified Windows path as the configured directory', () => {
    expect(() => { validateInstallationDirectory('D:\\Wish') }).not.toThrow()
    expect(() => { validateInstallationDirectory('\\\\server\\share\\Wish') }).not.toThrow()
    for (const directory of ['relative', 'C:relative', '\\rooted', '/opt/dsh']) {
      expect(() => { validateInstallationDirectory(directory) }).toThrow('fully qualified Windows path')
    }
  })
})
