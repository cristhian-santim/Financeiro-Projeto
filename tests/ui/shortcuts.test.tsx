// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { PeriodProvider, usePeriod } from '@/ui/period/PeriodProvider'
import { GlobalShortcuts } from '@/ui/shell/GlobalShortcuts'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/inicio' }))
afterEach(() => { cleanup(); push.mockReset() })

const Probe = () => { const p = usePeriod(); return <output data-testid="p">{p.year}-{p.month}</output> }
const mount = (initial = { year: 2026, month: 0 }) => render(
  <PeriodProvider initial={initial}><GlobalShortcuts /><Probe /><input aria-label="Buscar lançamentos" /><textarea aria-label="nota" /></PeriodProvider>,
)
const press = (key: string, target: Element = document.body, extra: object = {}) => fireEvent.keyDown(target, { key, ...extra })

describe('atalhos de teclado (como o app antigo)', () => {
  test('N abre um novo lançamento; ? abre a ajuda', () => {
    mount()
    press('n'); expect(push).toHaveBeenLastCalledWith('/lancamentos?novo=D')
    press('N'); expect(push).toHaveBeenCalledTimes(2)
    press('?'); expect(push).toHaveBeenLastCalledWith('/ajuda')
  })
  test('/ foca a busca', () => {
    mount()
    press('/')
    expect(document.activeElement).toBe(screen.getByLabelText('Buscar lançamentos'))
  })
  test('[ e ] andam um mês (virando o ano) ou um ano quando o período é o ano todo', () => {
    mount({ year: 2026, month: 0 })
    press('[')
    expect(screen.getByTestId('p').textContent).toBe('2025-11')
    press(']'); press(']')
    expect(screen.getByTestId('p').textContent).toBe('2026-1')
    cleanup(); mount({ year: 2026, month: -1 })
    press(']')
    expect(screen.getByTestId('p').textContent).toBe('2027--1')
  })
  test('digitando num campo, ou com Ctrl/Cmd/Alt, não dispara nada', () => {
    mount()
    press('n', screen.getByLabelText('Buscar lançamentos'))
    press('n', screen.getByLabelText('nota'))
    press('n', document.body, { ctrlKey: true })
    press('n', document.body, { metaKey: true })
    press('?', document.body, { altKey: true })
    expect(push).not.toHaveBeenCalled()
  })
})
