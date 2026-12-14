// @vitest-environment jsdom
import { describe, test, expect } from 'vitest'
import { mixc, themeVars, applyConfig, isDark } from '@/ui/theme'
import { DEFAULT_CFG } from '@/domain/config'

const cfg = (o: Record<string, unknown> = {}) => ({ ...DEFAULT_CFG, ...o })

describe('mixc', () => {
  test('mistura duas cores hex', () => {
    expect(mixc('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mixc('#0d7f5f', '#000000', 0)).toBe('#0d7f5f')
    expect(mixc('#0d7f5f', '#ffffff', 1)).toBe('#ffffff')
  })
})

describe('themeVars (porta do applyCfg)', () => {
  test('claro: --ac é a cor escolhida; escura clareia 25%', () => {
    expect(themeVars(cfg({ acc: '#0d7f5f' }), false)['--ac']).toBe('#0d7f5f')
    expect(themeVars(cfg({ acc: '#0d7f5f' }), true)['--ac']).toBe(mixc('#0d7f5f', '#ffffff', 0.25))
  })
  test('cor de destaque inválida volta para a padrão', () => {
    expect(themeVars(cfg({ acc: 'vermelho' }), false)['--ac']).toBe('#0d7f5f')
    expect(themeVars(cfg({ acc: '#12' }), false)['--ac']).toBe('#0d7f5f')
  })
  test('fonte grande = 16px, normal = 14.5px', () => {
    expect(themeVars(cfg({ fs: 'large' }), false)['--fs']).toBe('16px')
    expect(themeVars(cfg({ fs: 'normal' }), false)['--fs']).toBe('14.5px')
  })
  test('barra lateral: clara, destaque e escura (padrão) têm paletas diferentes', () => {
    expect(themeVars(cfg({ side: 'light' }), false)['--side']).toBe('#ffffff')
    expect(themeVars(cfg({ side: 'accent', acc: '#0d7f5f' }), false)['--side']).toBe(mixc('#0d7f5f', '#000000', 0.4))
    expect(themeVars(cfg({ side: 'dark', acc: '#0d7f5f' }), false)['--side']).toBe(mixc('#0a120e', '#0d7f5f', 0.13))
  })
})

describe('applyConfig', () => {
  test('tema auto remove data-theme; claro/escuro define; densidade e privacidade vão para o body', () => {
    const root = document.documentElement, body = document.body
    applyConfig(cfg({ theme: 'dark', dens: 'compact', priv: true }), root, body, false)
    expect(root.getAttribute('data-theme')).toBe('dark')
    expect(body.dataset.dens).toBe('compact')
    expect(body.classList.contains('priv')).toBe(true)
    expect(root.style.getPropertyValue('--ac')).not.toBe('')
    applyConfig(cfg({ theme: 'auto', priv: false }), root, body, false)
    expect(root.hasAttribute('data-theme')).toBe(false)
    expect(body.classList.contains('priv')).toBe(false)
  })
  test('isDark: escuro explícito, claro explícito e auto segue o sistema', () => {
    expect(isDark('dark', false)).toBe(true)
    expect(isDark('light', true)).toBe(false)
    expect(isDark('auto', true)).toBe(true)
    expect(isDark('auto', false)).toBe(false)
  })
})
