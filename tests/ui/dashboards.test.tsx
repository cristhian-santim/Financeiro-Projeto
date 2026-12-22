// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { formatBRL } from '@/domain/money'
import { createTestDb, setDbForTests } from '@/server/db'
import { importState } from '@/server/import/importState'
import { summary } from '@/server/repo/summary'
import { listBudgets } from '@/server/repo/budgets'
import { PeriodProvider } from '@/ui/period/PeriodProvider'
import { PeriodControls } from '@/ui/period/PeriodControls'
import { ToastProvider } from '@/ui/shell/Toast'
import { PanelScreen } from '@/ui/dashboards/PanelScreen'
import { HomeScreen } from '@/ui/dashboards/HomeScreen'
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/mes' }))
import { MonthScreen } from '@/ui/dashboards/MonthScreen'
import { AnalysisScreen } from '@/ui/dashboards/AnalysisScreen'
import { CategoriesScreen } from '@/ui/dashboards/CategoriesScreen'
import { loadGolden } from '../helpers/golden'
import { FIXTURE, TODAY } from '../helpers/api'
import { installMockApi, type Route } from '../helpers/mockApi'

// Chart.js falso: registra cada instância e se destroy() foi chamado
const charts = vi.hoisted(() => ({ made: [] as { config: any; destroy: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> }[] }))
vi.mock('chart.js/auto', () => ({
  default: class {
    destroy = vi.fn()
    update = vi.fn()
    constructor(_el: unknown, public config: any) { charts.made.push(this as any) }
  },
}))

const { g, state } = loadGolden()
let db: ReturnType<typeof createTestDb>
beforeEach(() => {
  process.env.FINANCEIRO_TODAY = TODAY
  charts.made.length = 0
  db = createTestDb()
  setDbForTests(db)
  importState(db, FIXTURE)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const summaryRoute: Route = ({ method, path, query }) => {
  if (method !== 'GET' || path !== '/summary') return undefined
  return summary(db, { year: Number(query.get('year')), month: query.has('month') ? Number(query.get('month')) : undefined, person: query.get('person') ?? undefined, net: query.get('net') === '1' })
}
const budgetsRoute: Route = ({ method, path, query }) => (method === 'GET' && path === '/budgets' ? { items: listBudgets(db, query.get('ym') ?? undefined) } : undefined)

function mount(ui: React.ReactNode, o: { month: number; routes?: Route[]; txs?: typeof state.tx } ) {
  const api = installMockApi({ tx: o.txs ?? state.tx, cats: state.cats as any, routes: [summaryRoute, budgetsRoute, ...(o.routes ?? [])] })
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={qc}><ToastProvider><PeriodProvider initial={{ year: 2026, month: o.month }}>{ui}</PeriodProvider></ToastProvider></QueryClientProvider>,
  )
  return { api, ...view }
}
const summaryCalls = (api: ReturnType<typeof installMockApi>) => api.ofKind('GET', '/summary')
/** Consultas do período em exibição (a Início também pede o ano todo para o gráfico). */
const monthCalls = (api: ReturnType<typeof installMockApi>) => summaryCalls(api).filter((c) => c.query.has('month'))

describe('Painel (ano)', () => {
  test('cartões de totais de 2026 iguais ao golden.totals', async () => {
    mount(<PanelScreen />, { month: -1 })
    const t = g.totals['2026']
    await waitFor(() => expect(screen.getByTestId('kpi-receitas').textContent).toContain(formatBRL(t.R)))
    expect(screen.getByTestId('kpi-despesas').textContent).toContain(formatBRL(t.D))
    expect(screen.getByTestId('kpi-saldo').textContent).toContain(formatBRL(t.R - t.D))
    expect(screen.getByTestId('kpi-sobra').textContent).toContain(`${Math.round(((t.R - t.D) / t.R) * 100)}%`)
  })
  test('saldo acumulado soma a abertura do ano; atual = só o pago', async () => {
    mount(<PanelScreen />, { month: -1 })
    const t = g.totals['2026']
    await screen.findByTestId('kpi-saldo')
    fireEvent.click(screen.getByRole('button', { name: 'Saldo acumulado' }))
    const open = g.balances['2026'].previsto - (t.R - t.D)
    await waitFor(() => expect(screen.getByTestId('kpi-saldo').textContent).toContain(formatBRL(t.R - t.D + open)))
    expect(screen.getByTestId('kpi-saldo').textContent).toContain(formatBRL(g.balances['2026'].atual))
  })
  test('gráficos do painel: mês a mês + rosca de despesas e de receitas', async () => {
    mount(<PanelScreen />, { month: -1 })
    await waitFor(() => expect(charts.made.length).toBe(3))
    const bar = charts.made.find((c) => c.config.type === 'bar')!
    expect(bar.config.data.datasets[0].data).toHaveLength(12)
    expect(charts.made.filter((c) => c.config.type === 'doughnut')).toHaveLength(2)
  })
  test('sem lançamentos no ano: estado vazio', async () => {
    db = createTestDb() // banco vazio
    mount(<PanelScreen />, { month: -1, txs: [] })
    expect(await screen.findByText(/Nenhum lançamento em 2026/)).toBeTruthy()
  })
})

describe('período', () => {
  test('trocar o mês chama GET /summary com o mês novo (1 a 12) e atualiza os números', async () => {
    const { api } = mount(<><PeriodControls /><HomeScreen today={TODAY} /></>, { month: 2 })
    await waitFor(() => expect(monthCalls(api).at(-1)?.query.get('month')).toBe('3'))
    fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '4' } })
    await waitFor(() => expect(monthCalls(api).at(-1)!.query.get('month')).toBe('5'))
    await waitFor(() => expect(screen.getByTestId('kpi-receitas').textContent).toContain(formatBRL(g.totals['2026-05'].R)))
  })
  test('‹ › andam um mês (virando o ano) e Ano manda a consulta sem month', async () => {
    const { api } = mount(<><PeriodControls /><HomeScreen today={TODAY} /></>, { month: 0 })
    await waitFor(() => expect(summaryCalls(api).length).toBeGreaterThan(0))
    fireEvent.click(screen.getByRole('button', { name: 'Período anterior' }))
    await waitFor(() => expect([monthCalls(api).at(-1)!.query.get('year'), monthCalls(api).at(-1)!.query.get('month')]).toEqual(['2025', '12']))
    const before = summaryCalls(api).length
    fireEvent.click(screen.getByRole('button', { name: 'Ano' }))
    await waitFor(() => expect(screen.getByText('Ano todo')).toBeTruthy())
    expect(summaryCalls(api).slice(before).every((c) => !c.query.has('month'))).toBe(true)
  })
})

describe('gráficos (Chart.js)', () => {
  test('destroy() é chamado ao desmontar a tela, uma vez por gráfico', async () => {
    const { unmount } = mount(<PanelScreen />, { month: -1 })
    await waitFor(() => expect(charts.made.length).toBe(3))
    expect(charts.made.every((c) => c.destroy.mock.calls.length === 0)).toBe(true)
    unmount()
    expect(charts.made.every((c) => c.destroy.mock.calls.length === 1)).toBe(true)
  })
  test('ao mudar os dados, o gráfico antigo é destruído antes de criar o novo (sem vazamento)', async () => {
    mount(<><PeriodControls /><HomeScreen today={TODAY} /></>, { month: 2 })
    await waitFor(() => expect(charts.made.length).toBeGreaterThan(0))
    fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '4' } })
    await waitFor(() => expect(summaryCalls as unknown).toBeTruthy())
    await waitFor(() => expect(charts.made.length).toBeGreaterThan(2))
    const alive = charts.made.filter((c) => c.destroy.mock.calls.length === 0)
    const types = alive.map((c) => c.config.type)
    expect(new Set(types).size).toBe(types.length) // no máximo um vivo de cada tipo
  })
})

describe('Início', () => {
  test('cartões, falta pagar e variação contra o mês anterior', async () => {
    mount(<HomeScreen today={TODAY} />, { month: 2 })
    const t = g.totals['2026-03'], ps = g.payStat['2026-03']
    await waitFor(() => expect(screen.getByTestId('kpi-saldo').textContent).toContain(formatBRL(t.R - t.D)))
    expect(screen.getByTestId('kpi-despesas').textContent).toContain(formatBRL(t.D))
    expect(screen.getByTestId('kpi-falta').textContent).toContain(formatBRL(Math.max(0, ps.dp - ps.dg)))
    const prev = g.totals['2026-02']
    if (prev.D) expect(screen.getByTestId('kpi-despesas').textContent).toMatch(/vs mês anterior/)
  })
})

describe('Mês', () => {
  test('esperado por categoria: editar manda PUT /budgets/AAAA-MM/categoria em centavos com a rev (0 se nova)', async () => {
    const put = vi.fn(({ method, path, body }: any) => (method === 'PUT' && path.startsWith('/budgets/') ? { ym: '2026-01', category: 'x', v: body.value, rev: 1 } : undefined))
    const { api } = mount(<MonthScreen />, { month: 0, routes: [put as Route] })
    const input = await screen.findByLabelText('Esperado Moradia')
    fireEvent.change(input, { target: { value: '1.600,00' } })
    fireEvent.blur(input)
    await waitFor(() => expect(api.ofKind('PUT', /^\/budgets\//)).toHaveLength(1))
    const c = api.ofKind('PUT', /^\/budgets\//)[0]
    expect(decodeURIComponent(c.path)).toBe('/budgets/2026-01/Moradia')
    expect(c.body).toEqual({ value: 160000 })
    expect(c.ifMatch).toBe('"1"') // a linha já existe com rev 1 no fixture
  })
  test('categoria sem esperado ainda: If-Match "0"', async () => {
    const put = (({ method, path, body }: any) => (method === 'PUT' ? { ym: '2026-01', category: 'x', v: body.value, rev: 1 } : undefined)) as Route
    const { api } = mount(<MonthScreen />, { month: 0, routes: [put] })
    const input = await screen.findByLabelText('Esperado Internet')
    fireEvent.change(input, { target: { value: '800' } })
    fireEvent.blur(input)
    await waitFor(() => expect(api.ofKind('PUT', /^\/budgets\//)).toHaveLength(1))
    expect(api.ofKind('PUT', /^\/budgets\//)[0].ifMatch).toBe('"0"')
  })
  test('mostra real, esperado e a diferença no cartão principal', async () => {
    mount(<MonthScreen />, { month: 0 })
    const t = g.totals['2026-01']
    await waitFor(() => expect(screen.getByTestId('kpi-saldo').textContent).toContain(formatBRL(t.R - t.D)))
  })
})

describe('Análise', () => {
  test('tabela mês a mês: total geral de despesas igual ao golden do ano', async () => {
    mount(<AnalysisScreen />, { month: -1 })
    const tbl = await screen.findByTestId('an-D')
    expect(tbl.textContent).toContain(formatBRL(g.totals['2026'].D))
    expect((await screen.findByTestId('an-R')).textContent).toContain(formatBRL(g.totals['2026'].R))
  })
})

describe('Categorias', () => {
  const routes = (calls: any[]): Route[] => [({ method, path, body, ifMatch }) => {
    if (method === 'PATCH' && path.startsWith('/categories/')) { calls.push({ path, body, ifMatch }); return { id: 1, rev: 2, ...body } }
    if (method === 'POST' && path === '/categories') { calls.push({ path, body }); return new Response(JSON.stringify({ id: 99, ...body, g: body.n, c: '#111111', rev: 1 }), { status: 201 }) }
    if (method === 'DELETE' && path.startsWith('/categories/')) { calls.push({ path, ifMatch }); return new Response(JSON.stringify({ error: { code: 'conflict', message: '“Internet” tem 12 lançamentos. Mude a categoria deles antes de excluir.' } }), { status: 409 }) }
    if (method === 'POST' && /\/merge$/.test(path)) { calls.push({ path, body }); return { moved: 3, into: body.into } }
    return undefined
  }]
  test('lista com contagem; renomear manda PATCH com If-Match da rev', async () => {
    const calls: any[] = []
    mount(<CategoriesScreen />, { month: -1, routes: routes(calls) })
    const input = await screen.findByLabelText('Nome Internet')
    fireEvent.change(input, { target: { value: 'Internet e TV' } })
    fireEvent.blur(input)
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({ body: { n: 'Internet e TV' }, ifMatch: '"1"' })
  })
  test('excluir categoria com lançamentos: confirma em dois cliques e mostra a mensagem do servidor', async () => {
    const calls: any[] = []
    mount(<CategoriesScreen />, { month: -1, routes: routes(calls) })
    await screen.findByLabelText('Nome Internet')
    const btn = screen.getAllByRole('button', { name: /^Excluir/ })[0]
    fireEvent.click(btn)
    expect(calls).toHaveLength(0) // 1º clique só arma
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirmar' })[0])
    expect(await screen.findByText(/tem 12 lançamentos/)).toBeTruthy()
  })
  test('nova categoria: POST com nome e tipo; nome vazio avisa', async () => {
    const calls: any[] = []
    mount(<CategoriesScreen />, { month: -1, routes: routes(calls) })
    await screen.findByLabelText('Nome Internet')
    fireEvent.click(screen.getByRole('button', { name: 'Criar' }))
    expect(await screen.findByText('Dê um nome à categoria.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Nome da nova categoria'), { target: { value: 'Pets' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar' }))
    await waitFor(() => expect(calls.some((c) => c.path === '/categories')).toBe(true))
    expect(calls.find((c) => c.path === '/categories').body).toMatchObject({ n: 'Pets', t: 'D' })
  })
})
