// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createTestDb, setDbForTests } from '@/server/db'
import { importState } from '@/server/import/importState'
import { formatBRL } from '@/domain/money'
import { chargesAt } from '@/domain/cards'
import { ymi } from '@/domain/dates'
import { PeriodProvider } from '@/ui/period/PeriodProvider'
import { ToastProvider } from '@/ui/shell/Toast'
import { LoanScreen } from '@/ui/loan/LoanScreen'
import { CardsScreen } from '@/ui/cards/CardsScreen'
import { ReceivablesScreen } from '@/ui/receivables/ReceivablesScreen'
import { loadGolden } from '../helpers/golden'
import { FIXTURE, TODAY } from '../helpers/api'
import { installMockApi } from '../helpers/mockApi'
import { realRoutes } from '../helpers/realApi'

vi.mock('chart.js/auto', () => ({ default: class { destroy = vi.fn(); constructor(_e: unknown, public config: unknown) {} } }))

const { g, state } = loadGolden()
let db: ReturnType<typeof createTestDb>
beforeEach(() => {
  process.env.FINANCEIRO_TODAY = TODAY
  db = createTestDb()
  setDbForTests(db)
  importState(db, FIXTURE)
})
afterEach(() => { vi.useRealTimers(); cleanup(); vi.unstubAllGlobals() })

function mount(ui: React.ReactNode, month = 11) {
  const api = installMockApi({ tx: [], cats: state.cats as any, routes: [realRoutes(db)] })
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(<QueryClientProvider client={qc}><ToastProvider><PeriodProvider initial={{ year: 2026, month }}>{ui}</PeriodProvider></ToastProvider></QueryClientProvider>)
  return { api, qc, ...view }
}
const writes = (api: ReturnType<typeof installMockApi>) => api.calls.filter((c) => c.method !== 'GET')

describe('Empréstimo', () => {
  test('o saldo com juros e o sem juros de hoje são os do golden', async () => {
    mount(<LoanScreen today={TODAY} />)
    const want = g.loan[TODAY]
    await waitFor(() => expect(screen.getByTestId('loan-balance').textContent).toBe(formatBRL(want.balance)))
    expect(screen.getByTestId('loan-principal').textContent).toBe(formatBRL(want.principal))
    expect(screen.getByTestId('loan-interest').textContent).toBe(formatBRL(want.balance - want.principal))
  })
  test('novo aporte atualiza a posição na hora, sem recarregar a página', async () => {
    const { api } = mount(<LoanScreen today={TODAY} />)
    const want = g.loan[TODAY]
    await waitFor(() => expect(screen.getByTestId('loan-principal').textContent).toBe(formatBRL(want.principal)))
    fireEvent.change(screen.getByLabelText('Valor (R$)'), { target: { value: '1.000,00' } })
    fireEvent.change(screen.getByLabelText('Observação'), { target: { value: 'reforma' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(screen.getByTestId('loan-principal').textContent).toBe(formatBRL(want.principal + 100000)))
    expect(screen.getByTestId('loan-balance').textContent).toBe(formatBRL(want.balance + 100000)) // aporte de hoje: ainda sem juros
    const post = writes(api).find((c) => c.method === 'POST')!
    expect(post.path).toBe('/loan/aportes')
    expect(post.body).toEqual({ d: TODAY, v: 100000, s: 'reforma' })
  })
  test('pagamento reduz a posição; valor zero é recusado antes de chamar a API', async () => {
    const { api } = mount(<LoanScreen today={TODAY} />)
    const want = g.loan[TODAY]
    await waitFor(() => expect(screen.getByTestId('loan-principal').textContent).toBe(formatBRL(want.principal)))
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'p' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    expect(await screen.findByText(/valor maior que zero/)).toBeTruthy()
    expect(writes(api)).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('Valor (R$)'), { target: { value: '250,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(screen.getByTestId('loan-principal').textContent).toBe(formatBRL(want.principal - 25000)))
    expect(writes(api)[0].path).toBe('/loan/payments')
  })
  test('excluir: o 1º clique pede confirmação; o 2º, em até 3 s, exclui; passados 3 s o botão volta', async () => {
    const { api } = mount(<LoanScreen today={TODAY} />)
    await screen.findAllByRole('button', { name: 'Excluir' })
    const first = screen.getAllByRole('button', { name: 'Excluir' })[0]
    fireEvent.click(first)
    expect(writes(api)).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: 'Confirmar' })).toHaveLength(1)
    // passou o prazo: desarma
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirmar' })[0]) // 2º clique dentro do prazo exclui
    vi.useRealTimers()
    await waitFor(() => expect(writes(api).filter((c) => c.method === 'DELETE')).toHaveLength(1))
    const del = writes(api).find((c) => c.method === 'DELETE')!
    expect(del.path).toMatch(/^\/loan\/(aportes|payments)\/.+/)
    expect(del.ifMatch).toMatch(/^"\d+"$/)
  })
  test('sem o 2º clique, o botão volta a "Excluir" depois de 3 s', async () => {
    mount(<LoanScreen today={TODAY} />)
    await screen.findAllByRole('button', { name: 'Excluir' })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir' })[0])
    expect(screen.getAllByRole('button', { name: 'Confirmar' })).toHaveLength(1)
    act(() => { vi.advanceTimersByTime(3100) })
    expect(screen.queryAllByRole('button', { name: 'Confirmar' })).toHaveLength(0)
  })
  test('trocar a taxa manda PATCH /loan/credores/principal com a rev; o saldo é recalculado', async () => {
    const { api } = mount(<LoanScreen today={TODAY} />)
    await waitFor(() => expect(screen.getByTestId('loan-balance')).toBeTruthy())
    const before = screen.getByTestId('loan-balance').textContent
    const rate = screen.getByLabelText('Taxa ao mês')
    fireEvent.change(rate, { target: { value: '2' } })
    fireEvent.blur(rate)
    await waitFor(() => expect(writes(api)).toHaveLength(1))
    expect(writes(api)[0]).toMatchObject({ method: 'PATCH', path: '/loan/credores/principal', body: { rate: 2 } })
    expect(writes(api)[0].ifMatch).toBe('"0"')
    await waitFor(() => expect(screen.getByTestId('loan-balance').textContent).not.toBe(before))
  })
})

describe('Cartão', () => {
  const ymOf = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, '0')}`
  test('a fatura do mês soma as cobranças do golden/domínio e lista uma linha por compra', async () => {
    mount(<CardsScreen today={TODAY} />, 11)
    const cards = (db.$client.prepare('select * from cards').all() as any[]).length
    expect(cards).toBeGreaterThan(0)
    const tot = await screen.findByTestId('card-total')
    const list = await import('@/server/repo/cards').then((m) => m.listCards(db) as any[])
    const L = chargesAt(list, ymi('2026-12'))
    await waitFor(() => expect(tot.textContent).toContain(formatBRL(L.reduce((s, z) => s + z.p.v, 0))))
    await waitFor(() => expect(screen.getAllByTestId('charge-row')).toHaveLength(L.length))
  })
  test('nova compra: monta o POST /cards em centavos e cai na fatura do mês certo', async () => {
    const { api } = mount(<CardsScreen today={TODAY} />, 11)
    await screen.findByTestId('card-total')
    fireEvent.change(screen.getByLabelText('Descrição da compra'), { target: { value: 'Celular' } })
    fireEvent.change(screen.getByLabelText('Valor da parcela'), { target: { value: '150,50' } })
    fireEvent.change(screen.getByLabelText('Parcelas'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lançar' }))
    await waitFor(() => expect(writes(api).filter((c) => c.path === '/cards')).toHaveLength(1))
    const b = writes(api).find((c) => c.path === '/cards')!.body
    expect(b).toMatchObject({ s: 'Celular', v: 15050, n: 3, d: TODAY, pe: 'Casa' })
    expect(typeof b.c).toBe('string')
    await waitFor(() => expect((db.$client.prepare("select count(*) c from cards where s = 'Celular'").get() as any).c).toBe(1))
  })
  test('só o total: manda total (a API divide pelas parcelas); sem descrição ou valor avisa e não chama a API', async () => {
    const { api } = mount(<CardsScreen today={TODAY} />, 11)
    await screen.findByTestId('card-total')
    fireEvent.click(screen.getByRole('button', { name: 'Lançar' }))
    expect(await screen.findByText(/Informe descrição, valor/)).toBeTruthy()
    expect(writes(api)).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('Descrição da compra'), { target: { value: 'TV' } })
    fireEvent.change(screen.getByLabelText('Valor total (opcional)'), { target: { value: '900,00' } })
    fireEvent.change(screen.getByLabelText('Parcelas'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lançar' }))
    await waitFor(() => expect(writes(api).filter((c) => c.path === '/cards')).toHaveLength(1))
    expect(writes(api).find((c) => c.path === '/cards')!.body).toMatchObject({ s: 'TV', total: 90000, n: 3 })
  })
  test('novo valor da parcela vale a partir do mês mostrado: POST …/price com {value, from}', async () => {
    const { api } = mount(<CardsScreen today={TODAY} />, 11)
    const input = (await screen.findAllByLabelText('Valor da parcela a partir deste mês'))[0]
    fireEvent.change(input, { target: { value: '77,00' } })
    fireEvent.blur(input)
    await waitFor(() => expect(writes(api).filter((c) => /\/price$/.test(c.path))).toHaveLength(1))
    expect(writes(api).find((c) => /\/price$/.test(c.path))!.body).toEqual({ value: 7700, from: '2026-12' })
  })
  test('excluir compra: dois cliques; o 1º só arma (texto de confirmação total), o 2º chama DELETE com If-Match', async () => {
    const { api } = mount(<CardsScreen today={TODAY} />, 11)
    const btn = (await screen.findAllByRole('button', { name: 'Excluir' }))[0]
    fireEvent.click(btn)
    expect(writes(api)).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar exclusão total' }))
    await waitFor(() => expect(writes(api).filter((c) => c.method === 'DELETE')).toHaveLength(1))
    expect(writes(api).find((c) => c.method === 'DELETE')!.ifMatch).toMatch(/^"\d+"$/)
  })
  test('cobrança sem lançamento próprio mostra "Contar nas despesas" (2 cliques) que chama POST …/count com o mês', async () => {
    db.$client.prepare('delete from transactions where p is not null').run() // nenhuma cobrança lançada ainda
    const { api } = mount(<CardsScreen today={TODAY} />, 11)
    const btn = (await screen.findAllByRole('button', { name: 'Contar nas despesas' }))[0]
    fireEvent.click(btn)
    expect(writes(api)).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: /Confirmar \(pode contar em dobro\)/ }))
    await waitFor(() => expect(writes(api).filter((c) => /\/count$/.test(c.path))).toHaveLength(1))
    expect(writes(api).find((c) => /\/count$/.test(c.path))!.body).toEqual({ ym: '2026-12' })
    void ymOf
  })
})

describe('A receber', () => {
  test('reembolsos: previsto, recebido e falta do mês e do ano iguais ao golden', async () => {
    mount(<ReceivablesScreen today={TODAY} />, 11)
    const want = g.receivables['2026-12']
    const tbl = await screen.findByTestId('rb-table')
    await waitFor(() => expect(tbl.textContent).toContain(formatBRL(want.planned || 0)))
    const rows = within(tbl).getAllByTestId('rb-row')
    expect(rows.length).toBeGreaterThan(0)
    const sumPlanned = rows.reduce((s, r) => s + Number(r.getAttribute('data-planned')), 0)
    expect(sumPlanned).toBe(want.planned)
  })
  test('"Registrar recebimento" cria a receita da pessoa: POST …/receive com valor e data', async () => {
    const { api } = mount(<ReceivablesScreen today={TODAY} />, 11)
    const row = (await screen.findAllByTestId('rb-row'))[0]
    const input = within(row).getByLabelText('Valor recebido')
    fireEvent.change(input, { target: { value: '50,00' } })
    fireEvent.click(within(row).getByRole('button', { name: 'Registrar recebimento' }))
    await waitFor(() => expect(writes(api).filter((c) => /\/receive$/.test(c.path))).toHaveLength(1))
    expect(writes(api).find((c) => /\/receive$/.test(c.path))!.body).toEqual({ value: 5000, date: TODAY })
  })
  test('excluir item reembolsável: dois cliques', async () => {
    const { api } = mount(<ReceivablesScreen today={TODAY} />, 11)
    const btn = (await screen.findAllByRole('button', { name: 'Excluir' }))[0]
    fireEvent.click(btn)
    expect(writes(api)).toHaveLength(0)
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirmar' })[0])
    await waitFor(() => expect(writes(api).filter((c) => c.method === 'DELETE')).toHaveLength(1))
  })
  test('cadastrar item: POST /receivables com pessoa, valor, parcelas e 1º mês', async () => {
    const { api } = mount(<ReceivablesScreen today={TODAY} />, 11)
    await screen.findByTestId('rb-table')
    fireEvent.change(screen.getByLabelText('Pessoa'), { target: { value: 'Ana' } })
    fireEvent.change(screen.getByLabelText('Valor por mês'), { target: { value: '35,90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }))
    await waitFor(() => expect(writes(api).filter((c) => c.path === '/receivables')).toHaveLength(1))
    expect(writes(api).find((c) => c.path === '/receivables')!.body).toMatchObject({ w: 'Ana', v: 3590, n: 0, m: true, d: '2026-12-01' })
  })
  test('devedores: novo registro entra na lista e o total a receber é emprestado − recebido', async () => {
    const { api } = mount(<ReceivablesScreen today={TODAY} />, 11)
    const total = await screen.findByTestId('dev-total')
    const before = (db.$client.prepare("select sum(case when t = 'e' then v else -v end) s from devs where ps is null or ps <> 'pend'").get() as any).s ?? 0
    await waitFor(() => expect(total.textContent).toBe(formatBRL(before)))
    fireEvent.change(screen.getByLabelText('Pessoa do registro'), { target: { value: 'Zé' } })
    fireEvent.change(screen.getByLabelText('Valor (R$)'), { target: { value: '100,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(writes(api).filter((c) => c.path === '/devs')).toHaveLength(1))
    expect(writes(api).find((c) => c.path === '/devs')!.body).toMatchObject({ w: 'Zé', t: 'e', v: 10000, d: TODAY })
    await waitFor(() => expect(screen.getByTestId('dev-total').textContent).toBe(formatBRL(before + 10000)))
  })
})

describe('Vários cartões e credores (tela)', () => {
  test('Cartão: adicionar um cartão manda PUT /cards/accounts e ele aparece na lista e no formulário da compra', async () => {
    const { api } = mount(<CardsScreen today={TODAY} />, 11)
    await screen.findByTestId('accounts-table')
    fireEvent.change(screen.getByPlaceholderText('Ex.: Cartão da Vitória'), { target: { value: 'Cartão B' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar cartão' }))
    await waitFor(() => expect(writes(api).find((c) => c.path === '/cards/accounts')).toBeTruthy())
    const put = writes(api).find((c) => c.path === '/cards/accounts')!
    expect(put.method).toBe('PUT')
    expect((put.body as any).items.map((a: any) => a.nome)).toEqual(['Cartão principal', 'Cartão B'])
    await waitFor(() => expect(within(screen.getByTestId('accounts-table')).getByDisplayValue('Cartão B')).toBeTruthy())
    expect(screen.getByLabelText('Filtrar por cartão')).toBeTruthy()
  })
  test('Empréstimo: adicionar credor manda POST /loan/credores e abre o credor novo', async () => {
    const { api } = mount(<LoanScreen today={TODAY} />)
    await screen.findByTestId('lenders-table')
    fireEvent.change(screen.getByPlaceholderText('Ex.: Banco, Glauco, minha mãe'), { target: { value: 'Banco' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar credor' }))
    await waitFor(() => expect(writes(api).find((c) => c.path === '/loan/credores')).toBeTruthy())
    expect(writes(api).find((c) => c.path === '/loan/credores')!.body).toEqual({ nome: 'Banco', rate: 0.5 })
    await waitFor(() => expect((screen.getByLabelText('Nome do credor') as HTMLInputElement).value).toBe('Banco'))
    expect(screen.getByTestId('loan-balance').textContent).toBe(formatBRL(0))
  })
})
