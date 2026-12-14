// @vitest-environment jsdom
// Medição das telas Lançamentos, Painel e Agenda com o React.Profiler. Não é teste de regressão: roda só com
// PERF_REPORT=1 e grava os números que vão para docs/perf.md.
//   PERF_OUT=/tmp/antes.txt PERF_REPORT=1 npx vitest run tests/ui/perf-measure.test.tsx
//
// Um Profiler pai "não vê" um filho que só releu o contexto (a atualização passa por baixo dele). Por isso o Profiler
// fica dentro de um componente que lê o período inteiro (`Probe`): ele é refeito a cada mudança de período, e o que ele
// mede (`actualDuration`) é o trabalho real dos componentes abaixo dele, zero quando nenhum deles renderizou de novo.
// Usa só a API estável (`usePeriod`), para rodar igual no código de antes e no de depois da otimização.
import fs from 'node:fs'
import { Profiler, type ReactNode } from 'react'
import { afterEach, beforeAll, describe, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createTestDb, setDbForTests } from '@/server/db'
import { importState } from '@/server/import/importState'
import { PeriodProvider, usePeriod } from '@/ui/period/PeriodProvider'
import { ToastProvider } from '@/ui/shell/Toast'
import { TransactionsScreen } from '@/ui/transactions/TransactionsScreen'
import { PanelScreen } from '@/ui/dashboards/PanelScreen'
import { AgendaScreen } from '@/ui/agenda/AgendaScreen'
import { seedLarge } from '../../scripts/seed-large'
import { FIXTURE, TODAY } from '../helpers/api'
import { installMockApi } from '../helpers/mockApi'
import { realRoutes } from '../helpers/realApi'

vi.mock('chart.js/auto', () => ({ default: class { destroy = vi.fn(); update = vi.fn() } }))

let db: ReturnType<typeof createTestDb>
let set: ReturnType<typeof usePeriod>['setPeriod']
const stats = { updates: 0, working: 0, ms: 0 }
const onRender = (_id: string, phase: string, actual: number) => {
  if (phase === 'mount') return
  stats.updates++
  if (actual >= 0.1) stats.working++
  stats.ms += actual
}
function Probe({ children }: { children: ReactNode }) {
  set = usePeriod().setPeriod
  return <Profiler id="screen" onRender={onRender}>{children}</Profiler>
}

async function mount(ui: ReactNode) {
  installMockApi({ tx: [], routes: [realRoutes(db)] })
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <PeriodProvider initial={{ year: 2026, month: -1 }}>
          <Probe>{ui}</Probe>
        </PeriodProvider>
      </ToastProvider>
    </QueryClientProvider>,
  )
}
const settle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 400)) }) }
const change = async (p: Parameters<typeof set>[0]) => { await act(async () => set(p)) }
async function measure(name: string, what: string, run: () => Promise<void> | void) {
  await settle()
  stats.updates = 0; stats.working = 0; stats.ms = 0
  await run()
  await settle()
  // o vitest silencia console.log: os números vão para um arquivo (PERF_OUT)
  fs.appendFileSync(process.env.PERF_OUT ?? 'perf-measure.txt', `${name} | ${what} | commits com trabalho=${stats.working} | ms de render=${stats.ms.toFixed(1)}\n`)
}

beforeAll(() => {
  process.env.FINANCEIRO_TODAY = TODAY
  db = createTestDb()
  setDbForTests(db)
  importState(db, FIXTURE)
  seedLarge(db, 2000)
})
afterEach(cleanup)

describe.skipIf(!process.env.PERF_REPORT)('medição', () => {
  test('Lançamentos', async () => {
    await mount(<TransactionsScreen today={TODAY} />)
    await waitFor(() => screen.getByTestId('sumline'))
    await measure('Lançamentos', 'digitar "aluguel" na busca (6 teclas)', async () => {
      const input = screen.getByLabelText('Filtrar lista')
      for (const v of ['a', 'al', 'alu', 'alug', 'aluga', 'aluguel']) fireEvent.change(input, { target: { value: v } })
    })
    await measure('Lançamentos', 'trocar o mês 3 vezes', async () => { for (const m of [0, 1, 2]) await change({ month: m }) })
    await measure('Lançamentos', 'trocar a pessoa 2 vezes', async () => { for (const p of ['Vitória', '']) await change({ person: p }) })
  }, 60_000)
  test('Painel', async () => {
    await mount(<PanelScreen />)
    await measure('Painel', 'trocar o mês 3 vezes (o painel é do ano)', async () => { for (const m of [0, 1, 2]) await change({ month: m }) })
    await measure('Painel', 'trocar a pessoa 2 vezes', async () => { for (const p of ['Vitória', '']) await change({ person: p }) })
  }, 60_000)
  test('Agenda', async () => {
    await mount(<AgendaScreen today={TODAY} />)
    await measure('Agenda', 'trocar o mês 3 vezes', async () => { for (const m of [0, 1, 2]) await change({ month: m }) })
    await measure('Agenda', 'trocar a pessoa 2 vezes (a agenda não filtra por pessoa)', async () => { for (const p of ['Vitória', '']) await change({ person: p }) })
  }, 60_000)
})
