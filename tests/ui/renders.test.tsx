// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createTestDb, setDbForTests } from '@/server/db'
import { importState } from '@/server/import/importState'
import { PeriodProvider, useMonth, usePeriod, usePeriodActions, usePerson, useYear } from '@/ui/period/PeriodProvider'
import { PersonFilter } from '@/ui/period/PersonFilter'
import { Shell } from '@/ui/shell/Shell'
import { ToastProvider } from '@/ui/shell/Toast'
import { TransactionsScreen } from '@/ui/transactions/TransactionsScreen'
import { PanelScreen } from '@/ui/dashboards/PanelScreen'
import { AgendaScreen } from '@/ui/agenda/AgendaScreen'
import { Doughnut } from '@/ui/charts/Doughnut'
import { FIXTURE, TODAY } from '../helpers/api'
import { installMockApi } from '../helpers/mockApi'
import { realRoutes } from '../helpers/realApi'

// Contadores de render: cada wrapper conta quando o componente de verdade é renderizado de novo.
const n = vi.hoisted(() => ({ sidebar: 0, topbar: 0, periodControls: 0, personFilter: 0, chart: 0, panel: 0, agenda: 0 }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/lancamentos' }))
vi.mock('chart.js/auto', () => ({ default: class { destroy = vi.fn(); update = vi.fn() } }))
vi.mock('@/ui/charts/ChartCanvas', async (orig) => {
  const a = await orig<typeof import('@/ui/charts/ChartCanvas')>()
  return { ...a, ChartCanvas: (p: React.ComponentProps<typeof a.ChartCanvas>) => { n.chart++; return <a.ChartCanvas {...p} /> } }
})
vi.mock('@/ui/shell/Sidebar', async (orig) => {
  const a = await orig<typeof import('@/ui/shell/Sidebar')>()
  return { ...a, Sidebar: (p: React.ComponentProps<typeof a.Sidebar>) => { n.sidebar++; return <a.Sidebar {...p} /> } }
})
vi.mock('@/ui/shell/Topbar', async (orig) => {
  const a = await orig<typeof import('@/ui/shell/Topbar')>()
  return { ...a, Topbar: (p: React.ComponentProps<typeof a.Topbar>) => { n.topbar++; return <a.Topbar {...p} /> } }
})
vi.mock('@/ui/period/PeriodControls', async (orig) => {
  const a = await orig<typeof import('@/ui/period/PeriodControls')>()
  return { ...a, PeriodControls: () => { n.periodControls++; return <a.PeriodControls /> } }
})
vi.mock('@/ui/dashboards/hooks', async (orig) => {
  const a = await orig<typeof import('@/ui/dashboards/hooks')>()
  return { ...a, useYearSummary: () => { n.panel++; return a.useYearSummary() } }
})
vi.mock('@/ui/agenda/hooks', async (orig) => {
  const a = await orig<typeof import('@/ui/agenda/hooks')>()
  return { ...a, useAgendaParams: () => { n.agenda++; return a.useAgendaParams() } }
})

let db: ReturnType<typeof createTestDb>
let actions: ReturnType<typeof usePeriodActions>
const Driver = () => { actions = usePeriodActions(); return null }

beforeEach(() => {
  process.env.FINANCEIRO_TODAY = TODAY
  for (const k of Object.keys(n) as (keyof typeof n)[]) n[k] = 0
  db = createTestDb()
  setDbForTests(db)
  importState(db, FIXTURE)
  installMockApi({ tx: [], routes: [realRoutes(db)] })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const shell = (ui: React.ReactNode, initial = { year: 2026, month: 2 }) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <PeriodProvider initial={initial}><Driver />{ui}</PeriodProvider>
      </ToastProvider>
    </QueryClientProvider>,
  )
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 350)) })

describe('digitar na busca de lançamentos', () => {
  test('não renderiza de novo a barra lateral, a barra superior nem os gráficos', async () => {
    const data: [string, number][] = [['A', 100], ['B', 200]]
    const colors = new Map([['A', '#111'], ['B', '#222']])
    shell(<Shell><TransactionsScreen today={TODAY} /><Doughnut data={data} colors={colors} label="Teste" /></Shell>)
    await screen.findByTestId('sumline')
    await settle()
    expect(n.chart).toBeGreaterThan(0) // o gráfico foi montado
    const before = { ...n }
    const input = screen.getByLabelText('Filtrar lista')
    for (const v of ['a', 'al', 'alu', 'alug']) fireEvent.change(input, { target: { value: v } })
    expect(n.sidebar).toBe(before.sidebar)
    expect(n.topbar).toBe(before.topbar)
    expect(n.periodControls).toBe(before.periodControls)
    expect(n.chart).toBe(before.chart)
    await settle() // passou o atraso de 250 ms: a lista muda, o resto continua igual
    expect(n.sidebar).toBe(before.sidebar)
    expect(n.topbar).toBe(before.topbar)
    expect(n.chart).toBe(before.chart)
  })
})

describe('contextos do período por valor', () => {
  test('quem só lê a pessoa não renderiza quando o mês ou o ano mudam; quem lê o ano não renderiza com o mês', async () => {
    const c = { person: 0, year: 0, month: 0, all: 0 }
    const P = () => { c.person++; return <i>{usePerson()}</i> }
    const Y = () => { c.year++; return <i>{useYear()}</i> }
    const M = () => { c.month++; return <i>{useMonth()}</i> }
    const A = () => { c.all++; return <i>{usePeriod().year}</i> }
    shell(<><P /><Y /><M /><A /></>)
    expect(c).toEqual({ person: 1, year: 1, month: 1, all: 1 })
    await act(async () => actions({ month: 5 }))
    expect(c).toEqual({ person: 1, year: 1, month: 2, all: 2 }) // só quem lê o mês (e o que lê tudo) renderiza
    await act(async () => actions({ year: 2025 }))
    expect(c).toEqual({ person: 1, year: 2, month: 2, all: 3 })
    await act(async () => actions({ person: 'Vitória' }))
    expect(c).toEqual({ person: 2, year: 2, month: 2, all: 4 })
  })
  test('pedir o mesmo período de novo não renderiza ninguém', async () => {
    let all = 0
    const A = () => { all++; usePeriod(); return null }
    shell(<A />)
    await act(async () => actions({ month: 2, year: 2026, person: '' }))
    expect(all).toBe(1)
  })
  test('a função de mudar o período é a mesma referência entre renderizações', async () => {
    const seen: unknown[] = []
    const A = () => { seen.push(usePeriodActions()); useMonth(); return null }
    shell(<A />)
    await act(async () => actions({ month: 7 }))
    expect(seen.length).toBeGreaterThan(1)
    expect(new Set(seen).size).toBe(1)
  })
  test('o filtro de pessoa não renderiza quando o mês muda, e escolher a pessoa muda o período', async () => {
    const Counted = () => { n.personFilter++; return <PersonFilter /> }
    shell(<Counted />)
    const before = n.personFilter
    await act(async () => actions({ month: 6 }))
    await act(async () => actions({ year: 2025 }))
    expect(n.personFilter).toBe(before)
    fireEvent.change(screen.getByLabelText('Pessoa'), { target: { value: 'Vitória' } })
    expect((screen.getByLabelText('Pessoa') as HTMLSelectElement).value).toBe('Vitória')
    fireEvent.click(screen.getByLabelText('Visão líquida'))
    expect((screen.getByLabelText('Visão líquida') as HTMLInputElement).checked).toBe(true)
  })
})

describe('telas só relêem o que usam', () => {
  test('Gráficos (do ano): trocar o mês não a renderiza; trocar a pessoa sim', async () => {
    shell(<PanelScreen />, { year: 2026, month: -1 })
    await settle()
    const before = n.panel
    for (const m of [0, 1, 2]) await act(async () => actions({ month: m }))
    expect(n.panel).toBe(before)
    await act(async () => actions({ person: 'Vitória' }))
    expect(n.panel).toBeGreaterThan(before)
  })
  test('Agenda: trocar a pessoa não a renderiza (ela não filtra por pessoa); trocar o mês sim', async () => {
    shell(<AgendaScreen today={TODAY} />)
    await settle()
    const before = n.agenda
    for (const p of ['Vitória', '']) await act(async () => actions({ person: p }))
    expect(n.agenda).toBe(before)
    await act(async () => actions({ month: 5 }))
    expect(n.agenda).toBeGreaterThan(before)
  })
  test('trocar a pessoa refaz o resumo dos Gráficos com a pessoa na consulta', async () => {
    const api = installMockApi({ tx: [], routes: [realRoutes(db)] })
    shell(<PanelScreen />, { year: 2026, month: -1 })
    await waitFor(() => expect(api.ofKind('GET', '/summary').length).toBeGreaterThan(0))
    await act(async () => actions({ person: 'Vitória' }))
    await waitFor(() => expect(api.ofKind('GET', '/summary').some((c) => c.query.get('person') === 'Vitória')).toBe(true))
  })
})
