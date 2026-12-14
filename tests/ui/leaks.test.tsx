// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createTestDb, setDbForTests } from '@/server/db'
import { importState } from '@/server/import/importState'
import { PeriodProvider } from '@/ui/period/PeriodProvider'
import { PanelScreen } from '@/ui/dashboards/PanelScreen'
import { GlobalShortcuts } from '@/ui/shell/GlobalShortcuts'
import { ToastProvider } from '@/ui/shell/Toast'
import { EditDialog } from '@/ui/transactions/EditDialog'
import { TransactionsScreen } from '@/ui/transactions/TransactionsScreen'
import { FIXTURE, TODAY } from '../helpers/api'
import { installMockApi } from '../helpers/mockApi'
import { realRoutes } from '../helpers/realApi'

const charts = vi.hoisted(() => ({ made: 0, destroyed: 0 }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/lancamentos' }))
vi.mock('chart.js/auto', () => ({
  default: class {
    constructor() { charts.made++ }
    destroy() { charts.destroyed++ }
  },
}))

beforeEach(() => {
  process.env.FINANCEIRO_TODAY = TODAY
  charts.made = 0
  charts.destroyed = 0
  const db = createTestDb()
  setDbForTests(db)
  importState(db, FIXTURE)
  installMockApi({ tx: [], routes: [realRoutes(db)] })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

const wrap = (ui: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ToastProvider><PeriodProvider initial={{ year: 2026, month: -1 }}>{ui}</PeriodProvider></ToastProvider>
  </QueryClientProvider>
)
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)) })

describe('gráficos', () => {
  test('navegar 50 vezes entre Painel e Lançamentos não deixa nenhum gráfico vivo', async () => {
    // o mesmo cliente de cache nas 50 idas e vindas, como no app (o Shell não desmonta)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const page = (which: 'painel' | 'lancamentos') => (
      <QueryClientProvider client={client}>
        <ToastProvider>
          <PeriodProvider initial={{ year: 2026, month: -1 }}>
            {which === 'painel' ? <PanelScreen /> : <TransactionsScreen today={TODAY} />}
          </PeriodProvider>
        </ToastProvider>
      </QueryClientProvider>
    )
    const view = render(page('painel'))
    for (let i = 0; i < 50; i++) {
      view.rerender(page(i % 2 === 0 ? 'lancamentos' : 'painel'))
      await settle()
    }
    view.unmount()
    await settle()
    expect(charts.made).toBeGreaterThan(20) // o Painel foi montado e criou gráficos muitas vezes
    expect(charts.made - charts.destroyed).toBe(0)
  })

  test('sair da tela antes de a biblioteca carregar não cria gráfico', async () => {
    const view = render(wrap(<PanelScreen />))
    view.unmount() // o import() ainda está pendente
    await settle()
    expect(charts.made).toBe(0)
  })
})

describe('gráficos: troca de configuração', () => {
  test('mudar a configuração antes de a biblioteca carregar não deixa o primeiro gráfico vivo', async () => {
    const { ChartCanvas } = await import('@/ui/charts/ChartCanvas')
    const cfg = (n: number) => ({ type: 'bar' as const, data: { labels: ['a'], datasets: [{ data: [n] }] } })
    const view = render(<ChartCanvas config={cfg(1)} label="t" />)
    view.rerender(<ChartCanvas config={cfg(2)} label="t" />) // o import() do primeiro ainda não resolveu
    view.rerender(<ChartCanvas config={cfg(3)} label="t" />)
    await settle()
    expect(charts.made - charts.destroyed).toBe(1) // só o último está vivo
    view.unmount()
    expect(charts.made - charts.destroyed).toBe(0)
  })
})

describe('ouvintes globais', () => {
  type Tracker = { added: Map<string, number>; removed: Map<string, number> }
  /** Conta add/removeEventListener em window, document e MediaQueryList. */
  function track(): Tracker {
    const t: Tracker = { added: new Map(), removed: new Map() }
    const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)
    for (const [name, target] of [['window', window], ['document', document]] as const) {
      const add = target.addEventListener.bind(target)
      const rem = target.removeEventListener.bind(target)
      vi.spyOn(target, 'addEventListener').mockImplementation((type: string, ...rest: unknown[]) => { bump(t.added, `${name}:${type}`); return (add as Function)(type, ...rest) })
      vi.spyOn(target, 'removeEventListener').mockImplementation((type: string, ...rest: unknown[]) => { bump(t.removed, `${name}:${type}`); return (rem as Function)(type, ...rest) })
    }
    return t
  }
  const own = (m: Map<string, number>) => [...m].filter(([k]) => /keydown|resize|scroll|focus|click/.test(k))

  test('atalhos globais e diálogo de edição: tudo o que se adiciona em window/document é removido ao desmontar', async () => {
    const t = track()
    const view = render(wrap(<><GlobalShortcuts /><EditDialog row={null} categories={[]} today={TODAY} defaultDate="2026-12-14" notify={() => {}} onClose={() => {}} onCreate={async () => null} onUpdate={async () => null} onDuplicate={async () => null} onDelete={async () => {}} ensureCategory={async () => {}} /></>))
    await settle()
    const addedKeys = own(t.added)
    expect(addedKeys.length).toBeGreaterThan(0) // o teste enxerga os ouvintes
    view.unmount()
    for (const [k, n] of addedKeys) expect(t.removed.get(k) ?? 0, `${k} adicionado ${n}× e removido`).toBe(n)
  })

  test('montar e desmontar 30 vezes não acumula ouvintes de teclado', async () => {
    const t = track()
    for (let i = 0; i < 30; i++) {
      const v = render(wrap(<GlobalShortcuts />))
      v.unmount()
    }
    expect(t.added.get('document:keydown')).toBe(30)
    expect(t.removed.get('document:keydown')).toBe(30)
  })

  test('um atalho depois de desmontar não faz mais nada', async () => {
    const view = render(wrap(<GlobalShortcuts />))
    view.unmount()
    expect(() => fireEvent.keyDown(document, { key: ']' })).not.toThrow()
    expect(screen.queryByText('N')).toBeNull()
  })
})
