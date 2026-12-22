// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Tx } from '@/domain/types'
import { formatBRL } from '@/domain/money'
import { sumBy } from '@/domain/aggregates'
import { PeriodProvider } from '@/ui/period/PeriodProvider'
import { ToastProvider } from '@/ui/shell/Toast'
import { TransactionsScreen } from '@/ui/transactions/TransactionsScreen'
import { loadGolden } from '../helpers/golden'
import { installMockApi } from '../helpers/mockApi'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const TODAY = '2026-12-14'
function renderScreen(month: number, year = 2026) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <PeriodProvider initial={{ year, month }}>
          <TransactionsScreen today={TODAY} />
        </PeriodProvider>
      </ToastProvider>
    </QueryClientProvider>,
  )
}
const tx = (o: Partial<Tx> & { id: string }): Tx => ({ d: '2026-03-10', s: 'Compra', t: 'D', c: 'Alimentação', v: 1000, pe: 'Casa', fp: '', ...o })
const sum = () => screen.getByTestId('sumline')
const rows = () => screen.queryAllByRole('row').filter((r) => r.hasAttribute('data-id'))
const rowOf = (text: string) => rows().find((r) => within(r).queryByText(text))!

describe('linha de resumo', () => {
  const { g, state } = loadGolden()
  test.each([2, 5, 8, -1])('mês %s: despesas, receitas e saldo iguais ao golden.totals', async (month) => {
    installMockApi({ tx: state.tx })
    const key = month < 0 ? '2026' : `2026-${String(month + 1).padStart(2, '0')}`
    const want = g.totals[key]
    renderScreen(month)
    const n = state.tx.filter((t) => !t.h && t.d.startsWith(key)).length
    await waitFor(() => expect(within(sum()).getByText(String(n))).toBeTruthy())
    const text = sum().textContent!
    expect(text).toContain(`Despesas ${formatBRL(want.D)}`)
    expect(text).toContain(`Receitas ${formatBRL(want.R)}`)
    expect(text).toContain(`Saldo ${formatBRL(want.R - want.D)}`)
  })
  test('cancelado e oculto não entram nos totais, mas o cancelado aparece na lista', async () => {
    installMockApi({ tx: [tx({ id: 'a', v: 1000 }), tx({ id: 'b', v: 5000, ps: 'cancel', s: 'Cancelada' }), tx({ id: 'c', v: 7000, h: true, s: 'Detalhe' })] })
    renderScreen(2)
    await screen.findByText('Cancelada')
    expect(sum().textContent).toContain(`Despesas ${formatBRL(1000)}`)
    expect(screen.queryByText('Detalhe')).toBeNull()
  })
})

describe('estado vazio', () => {
  test('banco vazio mostra "Nada por aqui" e o botão Novo lançamento abre o formulário', async () => {
    installMockApi({ tx: [] })
    renderScreen(2)
    expect(await screen.findByText('Nada por aqui')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Importar backup/ }).getAttribute('href')).toBe('/dados')
    fireEvent.click(screen.getByRole('button', { name: /Novo lançamento/ }))
    expect(await screen.findByRole('heading', { name: 'Novo lançamento' })).toBeTruthy()
  })
})

describe('lançamento rápido', () => {
  test('valor 0: avisa e não chama a API', async () => {
    const api = installMockApi({ tx: [] })
    renderScreen(2)
    await screen.findByText('Nada por aqui')
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'pão' } })
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: /Adicionar/ }))
    expect(await screen.findByText('Informe um valor maior que zero.')).toBeTruthy()
    expect(api.ofKind('POST', '/transactions')).toHaveLength(0)
  })
  test('valor válido: cria em centavos, avisa com Desfazer e a linha aparece', async () => {
    const api = installMockApi({ tx: [] })
    renderScreen(2)
    await screen.findByText('Nada por aqui')
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-03-12' } })
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'pão' } })
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '12,50' } })
    fireEvent.click(screen.getByRole('button', { name: /Adicionar/ }))
    expect(await screen.findByText(/Lançado: R\$\s12,50 em Alimentação/)).toBeTruthy()
    expect(api.ofKind('POST', '/transactions')[0].body).toMatchObject({ d: '2026-03-12', s: 'pão', t: 'D', c: 'Alimentação', v: 1250, pe: 'Casa' })
    expect(await screen.findByText('pão')).toBeTruthy()
    fireEvent.click(screen.getByText('Desfazer'))
    await waitFor(() => expect(screen.queryByText('pão')).toBeNull())
    expect(api.ofKind('DELETE', /^\/transactions\//)).toHaveLength(1)
  })
})

describe('excluir e desfazer', () => {
  test('exclui com If-Match, mostra Desfazer e desfazer recria o mesmo lançamento (mesmo id)', async () => {
    const api = installMockApi({ tx: [tx({ id: 'x1', s: 'Mercado', v: 4590, nt: 'nota' })] })
    renderScreen(2)
    await screen.findByText('Mercado')
    fireEvent.click(within(rowOf('Mercado')).getByRole('button', { name: 'Excluir' }))
    expect(await screen.findByText('1 lançamento(s) excluído(s)')).toBeTruthy()
    expect(api.ofKind('DELETE', '/transactions/x1')[0].ifMatch).toBe('"1"')
    await waitFor(() => expect(screen.queryByText('Mercado')).toBeNull())
    fireEvent.click(screen.getByText('Desfazer'))
    expect(await screen.findByText('Mercado')).toBeTruthy()
    expect(api.ofKind('POST', '/transactions')[0].body).toMatchObject({ id: 'x1', s: 'Mercado', v: 4590, d: '2026-03-10', nt: 'nota' })
    expect(api.ofKind('POST', '/transactions')[0].body.rev).toBeUndefined()
  })
  test('lançamento ligado à agenda volta pelo "pagar" da ocorrência (o status da agenda é restaurado)', async () => {
    const api = installMockApi({ tx: [tx({ id: 'ag1', s: 'Internet', v: 11990, ag: 'internet|2026-03', pd: '2026-03-10' })] })
    renderScreen(2)
    await screen.findByText('Internet')
    fireEvent.click(within(rowOf('Internet')).getByRole('button', { name: 'Excluir' }))
    await screen.findByText('1 lançamento(s) excluído(s)')
    fireEvent.click(screen.getByText('Desfazer'))
    await waitFor(() => expect(api.ofKind('POST', /\/agenda\/occurrences\/.+\/pay$/)).toHaveLength(1))
    const call = api.ofKind('POST', /\/pay$/)[0]
    expect(decodeURIComponent(call.path)).toContain('internet|2026-03')
    expect(call.body).toMatchObject({ date: '2026-03-10', value: 11990 })
    expect(api.ofKind('POST', '/transactions')).toHaveLength(0)
  })
})

describe('muitos lançamentos', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => tx({ id: `m${i}`, s: `Compra ${i}`, d: `2026-03-${String(1 + (i % 28)).padStart(2, '0')}`, v: 1000 }))
  test('500 lançamentos: o resumo conta todos, só uma janela vai para o DOM e dá para rolar até o último (sem corte em 300)', async () => {
    const data = many(500)
    installMockApi({ tx: data })
    renderScreen(2)
    await waitFor(() => expect(within(sum()).getByText('500')).toBeTruthy())
    expect(sum().textContent).toContain(`Despesas ${formatBRL(500 * 1000)}`)
    expect(screen.queryByText(/Mostrando 300/)).toBeNull()
    expect(rows().length).toBeGreaterThan(0)
    expect(rows().length).toBeLessThan(120)
    const last = [...data].sort((a, b) => b.d.localeCompare(a.d) || data.indexOf(b) - data.indexOf(a)).pop()!
    expect(rows().some((r) => r.getAttribute('data-id') === last.id)).toBe(false)
    const box = screen.getByTestId('tx-scroll')
    box.scrollTop = 10_000_000
    fireEvent.scroll(box)
    await waitFor(() => expect(rows().some((r) => r.getAttribute('data-id') === last.id)).toBe(true))
  })
  test('mais de uma página da API (1200 no ano): carrega todas e o resumo conta todas', async () => {
    const data = Array.from({ length: 1200 }, (_, i) => tx({ id: `y${i}`, s: `L${i}`, d: `2026-${String(1 + (i % 12)).padStart(2, '0')}-10`, v: 100 }))
    const api = installMockApi({ tx: data })
    renderScreen(-1)
    await waitFor(() => expect(within(sum()).getByText('1200')).toBeTruthy(), { timeout: 4000 })
    expect(api.ofKind('GET', '/transactions').length).toBeGreaterThanOrEqual(3)
  })
})

describe('filtros', () => {
  const data = [tx({ id: 'd1', s: 'Despesa A' }), tx({ id: 'r1', s: 'Receita A', t: 'R', c: 'Salário V', v: 50000 }), tx({ id: 'p1', s: 'Pendente A', ps: 'pend', d: '2026-03-20' })]
  test('tipo: Receitas manda type=R e mostra só receitas', async () => {
    const api = installMockApi({ tx: data })
    renderScreen(2)
    await screen.findByText('Despesa A')
    fireEvent.click(screen.getByRole('button', { name: 'Receitas' }))
    await waitFor(() => expect(screen.queryByText('Despesa A')).toBeNull())
    expect(screen.getByText('Receita A')).toBeTruthy()
    expect(api.ofKind('GET', '/transactions').at(-1)!.query.get('type')).toBe('R')
  })
  test('status Pendentes manda status=open; Limpar filtros volta ao todo', async () => {
    const api = installMockApi({ tx: data })
    renderScreen(2)
    await screen.findByText('Despesa A')
    fireEvent.change(screen.getByLabelText('Filtro de status'), { target: { value: 'pend' } })
    await waitFor(() => expect(screen.queryByText('Despesa A')).toBeNull())
    expect(screen.getByText('Pendente A')).toBeTruthy()
    expect(api.ofKind('GET', '/transactions').at(-1)!.query.get('status')).toBe('open')
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(await screen.findByText('Despesa A')).toBeTruthy()
  })
  test('o período manda from/to do mês', async () => {
    const api = installMockApi({ tx: data })
    renderScreen(2)
    await screen.findByText('Despesa A')
    const q = api.ofKind('GET', '/transactions')[0].query
    expect([q.get('from'), q.get('to')]).toEqual(['2026-03-01', '2026-03-31'])
  })
})

describe('edição, status, duplicar e lote', () => {
  test('clicar no status alterna pago ↔ pendente com If-Match (PATCH)', async () => {
    const api = installMockApi({ tx: [tx({ id: 's1', s: 'Luz' })] })
    renderScreen(2)
    await screen.findByText('Luz')
    fireEvent.click(within(rowOf('Luz')).getByRole('button', { name: /Pago/ }))
    await waitFor(() => expect(api.ofKind('PATCH', '/transactions/s1')).toHaveLength(1))
    const c = api.ofKind('PATCH', '/transactions/s1')[0]
    expect(c.ifMatch).toBe('"1"')
    expect(c.body).toEqual({ ps: 'pend', pv: null, pd: null })
    fireEvent.click(await within(rowOf('Luz')).findByRole('button', { name: /Pendente|Atrasado/ }))
    await waitFor(() => expect(api.ofKind('PATCH', '/transactions/s1')).toHaveLength(2))
    expect(api.ofKind('PATCH', '/transactions/s1')[1].ifMatch).toBe('"2"')
    expect(api.ofKind('PATCH', '/transactions/s1')[1].body).toEqual({ ps: null, pv: null, pd: TODAY })
  })
  test('editar: abre o formulário preenchido, valor 0 é recusado e salvar manda PATCH em centavos', async () => {
    const api = installMockApi({ tx: [tx({ id: 'e1', s: 'Aluguel', v: 150000, c: 'Moradia' })] })
    renderScreen(2)
    await screen.findByText('Aluguel')
    fireEvent.click(within(rowOf('Aluguel')).getByText('Aluguel'))
    const dlg = await screen.findByRole('dialog', { name: 'Editar lançamento' })
    const v = within(dlg).getByLabelText('Valor (R$)') as HTMLInputElement
    expect(v.value).toBe('1500,00')
    fireEvent.change(v, { target: { value: '0' } })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByText('Informe um valor maior que zero.')).toBeTruthy()
    expect(api.ofKind('PATCH', /./)).toHaveLength(0)
    fireEvent.change(v, { target: { value: '1.620,90' } })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => expect(api.ofKind('PATCH', '/transactions/e1')).toHaveLength(1))
    expect(api.ofKind('PATCH', '/transactions/e1')[0].body).toMatchObject({ v: 162090, s: 'Aluguel', c: 'Moradia', d: '2026-03-10' })
    expect(api.ofKind('PATCH', '/transactions/e1')[0].ifMatch).toBe('"1"')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
  test('pagamento parcial exige valor pago menor que o total', async () => {
    const api = installMockApi({ tx: [tx({ id: 'e2', s: 'Dentista', v: 20000 })] })
    renderScreen(2)
    await screen.findByText('Dentista')
    fireEvent.click(within(rowOf('Dentista')).getByText('Dentista'))
    const dlg = await screen.findByRole('dialog')
    fireEvent.change(within(dlg).getByLabelText('Status'), { target: { value: 'part' } })
    fireEvent.change(within(dlg).getByLabelText(/Valor já/), { target: { value: '200,00' } })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByText(/No pagamento parcial/)).toBeTruthy()
    expect(api.ofKind('PATCH', /./)).toHaveLength(0)
  })
  test('duplicar cria uma cópia (nova, sem id nem rev) e abre a cópia para edição', async () => {
    const api = installMockApi({ tx: [tx({ id: 'u1', s: 'Padaria', v: 2500, nt: 'x' })] })
    renderScreen(2)
    await screen.findByText('Padaria')
    fireEvent.click(within(rowOf('Padaria')).getByRole('button', { name: 'Duplicar' }))
    await waitFor(() => expect(api.ofKind('POST', '/transactions')).toHaveLength(1))
    const b = api.ofKind('POST', '/transactions')[0].body
    expect(b).toMatchObject({ s: 'Padaria', v: 2500, t: 'D', c: 'Alimentação', pe: 'Casa', nt: 'x' })
    expect(b.id).toBeUndefined()
    expect(await screen.findByRole('dialog', { name: 'Editar lançamento' })).toBeTruthy()
  })
  test('seleção em lote: barra com contagem; Pago/recebido manda batch status=paid; Limpar seleção', async () => {
    const api = installMockApi({ tx: [tx({ id: 'b1', s: 'Um' }), tx({ id: 'b2', s: 'Dois' }), tx({ id: 'b3', s: 'Três' })] })
    renderScreen(2)
    await screen.findByText('Um')
    fireEvent.click(within(rowOf('Um')).getByRole('checkbox'))
    fireEvent.click(within(rowOf('Dois')).getByRole('checkbox'))
    expect(await screen.findByText('2 selecionado(s)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Pago/recebido' }))
    await waitFor(() => expect(api.ofKind('POST', '/transactions/batch')).toHaveLength(1))
    expect(api.ofKind('POST', '/transactions/batch')[0].body).toEqual({ ids: expect.arrayContaining(['b1', 'b2']), action: 'status', value: 'paid' })
    await waitFor(() => expect(screen.queryByText('2 selecionado(s)')).toBeNull())
  })
  test('lote: excluir pede o batch delete e o Desfazer recria os dois', async () => {
    const api = installMockApi({ tx: [tx({ id: 'b1', s: 'Um' }), tx({ id: 'b2', s: 'Dois' })] })
    renderScreen(2)
    await screen.findByText('Um')
    fireEvent.click(within(rowOf('Um')).getByRole('checkbox'))
    fireEvent.click(within(rowOf('Dois')).getByRole('checkbox'))
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir selecionados' }))
    expect(await screen.findByText('2 lançamento(s) excluído(s)')).toBeTruthy()
    expect(api.ofKind('POST', '/transactions/batch')[0].body).toMatchObject({ action: 'delete' })
    fireEvent.click(screen.getByText('Desfazer'))
    await waitFor(() => expect(api.ofKind('POST', '/transactions')).toHaveLength(2))
  })
  test('conflito (409) ao salvar: avisa e recarrega, sem sumir com a tela', async () => {
    const api = installMockApi({ tx: [tx({ id: 'k1', s: 'Conflito' })] })
    renderScreen(2)
    await screen.findByText('Conflito')
    api.db.tx[0].rev = 7 // outro app alterou no meio
    fireEvent.click(within(rowOf('Conflito')).getByRole('button', { name: /Pago/ }))
    expect(await screen.findByText('Alguém alterou este registro; recarregamos.')).toBeTruthy()
    expect(screen.getByText('Conflito')).toBeTruthy()
  })
})

describe('despesa no crédito', () => {
  const accounts = { items: [{ id: 'principal', nome: 'Cartão principal', close: 15, due: 20 }], rev: 0 }
  const routes = [
    ({ path, method }: { path: string; method: string }) => (path === '/cards/accounts' && method === 'GET' ? accounts : undefined),
    ({ path, method, body }: { path: string; method: string; body: any }) =>
      path === '/cards' && method === 'POST' ? { card: { id: 'c1', d: body.d.slice(8) > '15' ? '2026-03-20' : '2026-02-20' }, charges: 1 } : undefined,
  ]
  test('com Crédito, a compra de 20/02 vai para o Cartão e entra na fatura de março (não vira lançamento solto)', async () => {
    const api = installMockApi({ tx: [], routes: routes as never })
    renderScreen(1)
    fireEvent.click(await screen.findByRole('button', { name: /Novo lançamento/ }))
    await screen.findByRole('heading', { name: 'Novo lançamento' })
    const dlg = within(screen.getByRole('dialog'))
    fireEvent.change(dlg.getByPlaceholderText('0,00'), { target: { value: '50' } })
    fireEvent.change(dlg.getByPlaceholderText('Ex.: Mercado'), { target: { value: 'Farmácia' } })
    fireEvent.change(dlg.getByDisplayValue(/^\d{4}-\d{2}-\d{2}$/), { target: { value: '2026-02-20' } })
    fireEvent.change(dlg.getByLabelText(/Forma de pagamento/), { target: { value: 'crédito' } })
    expect(await dlg.findByText(/vence em/)).toBeTruthy()
    expect(dlg.getByText('março')).toBeTruthy()
    fireEvent.click(dlg.getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(api.calls.find((c) => c.path === '/cards' && c.method === 'POST')).toBeTruthy())
    const posts = api.calls.filter((c) => c.method === 'POST')
    expect(posts.map((c) => c.path)).toEqual(['/cards'])
    expect(posts[0].body).toMatchObject({ s: 'Farmácia', v: 5000, d: '2026-02-20', n: 1 })
  })
})

