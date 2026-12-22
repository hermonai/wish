// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BootPage } from '../src/boot-page.ts'

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function mount() {
  const el = document.createElement('div')
  document.body.append(el)
  return { el, page: new BootPage(el) }
}

describe('BootPage', () => {
  it('draws the loading skeleton before any plugin state arrives', () => {
    const { el } = mount()
    expect(el.firstElementChild?.getAttribute('data-dsh-boot')).toBe('')
    expect(el.textContent).toContain('HARNESS')
    expect(el.textContent).toContain('Loading plugins…')
  })

  it('keeps loading while entries are active or loading', () => {
    const { el, page } = mount()
    page.setTotal(2)
    const spinner = el.querySelector<HTMLElement>('[data-dsh-boot-spinner]')
    expect(spinner?.style.getPropertyValue('--dsh-boot-arc')).toBe('72deg')
    page.setState('a', 'active')
    expect(spinner?.style.getPropertyValue('--dsh-boot-arc')).toBe('180deg')
    page.setState('b', 'loading')
    expect(el.querySelector('[data-dsh-boot-spinner]')).toBe(spinner)
    page.setState('b', 'active')
    expect(spinner?.style.getPropertyValue('--dsh-boot-arc')).toBe('288deg')
    expect(el.textContent).toContain('Loading plugins…')
    expect(el.textContent).not.toContain('Failed to load plugins')
  })

  it('lists failed entries', () => {
    const { el, page } = mount()
    page.setState('@deepseek-ai/dsh-client-ui-layout', 'failed')
    page.setState('ok', 'active')
    page.setState('@deepseek-ai/dsh-client-ui-tool', 'failed')
    expect(el.textContent).toContain('@deepseek-ai/dsh-client-ui-layout')
    expect(el.textContent).toContain('@deepseek-ai/dsh-client-ui-tool')
    expect(el.textContent).not.toContain('ok')
    expect(el.textContent).not.toContain('Loading plugins…')
  })

  it('shows the complete sweep report', () => {
    const { el, page } = mount()
    const report = 'web boot: 1 entry did not activate\nx: pending (waiting for service: y)'
    page.fail(report)
    page.setState('a', 'active')
    expect(el.textContent).toContain(report)
    expect(el.textContent).not.toContain('Loading plugins…')
  })

  it('detaches on disposal', () => {
    const { el, page } = mount()
    page.dispose()
    expect(el.childNodes).toHaveLength(0)
  })
})

describe('a branded edition', () => {
  const brand = { id: 'example', lang: 'en', names: { en: 'Example Farm', zh: '示例农场' }, mark: 'brand/mark.svg', release: 'preview' }

  it.each([['zh-CN', '示例农场'], ['fr-FR', 'Example Farm']])('shows its name, mark and background in %s', (language, name) => {
    vi.stubGlobal('__WISH_BRAND__', { ...brand, surface: { light: '#fbfaf6', dark: '#151517' } })
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(language)
    const { el, page } = mount()
    const boot = el.firstElementChild as HTMLElement
    expect(boot.textContent).toContain(name)
    expect(boot.textContent).not.toContain('HARNESS')
    expect(boot.querySelector('img')?.getAttribute('src')).toBe('brand/mark.svg')
    expect(boot.style.getPropertyValue('--dsh-boot-surface-light')).toBe('#fbfaf6')
    expect(document.title).toBe(name)
    page.fail('broken')
    expect(boot.textContent).toContain(name)
  })

  it('keeps the default background without a surface', () => {
    vi.stubGlobal('__WISH_BRAND__', brand)
    expect((mount().el.firstElementChild as HTMLElement).style.getPropertyValue('--dsh-boot-surface-light')).toBe('')
  })
})
