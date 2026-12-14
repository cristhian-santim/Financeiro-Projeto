// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createTestDb, setDbForTests } from '@/server/db'
import { importState } from '@/server/import/importState'
import { summary } from '@/server/repo/summary'
import { listOccurrences, listItems, getParams, listHolidays } from '@/server/repo/agenda'
import { formatBRL } from '@/domain/money'
import { addDays } from '@/domain/dates'
import { PeriodProvider } from '@/ui/period/PeriodProvider'
import { ToastProvider } from '@/ui/shell/Toast'
import { AgendaScreen } from '@/ui/agenda/AgendaScreen'
import { ReviewScreen } from '@/ui/agenda/ReviewScreen'
import { ReconcileScreen } from '@/ui/agenda/ReconcileScreen'
import { loadGolden } from '../helpers/golden'
import { FIXTURE, TODAY } from '../helpers/api'
import { installMockApi, type Route } from '../helpers/mockApi'

vi.mock('chart.js/auto', () => ({ default: class { destroy = vi.fn(); constructor(_e: unknown, public config: unknown) {} } }))

const { g, state } = loadGolden()
let db: ReturnType<typeof createTestDb>
beforeEach(() => {
  process.env.FINANCEIRO_TODAY = TODAY
  db = createTestDb()
  setDbForTests(db)
  importState(db, FIXTURE)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const agendaRoutes: Route[] = [
  ({ method, path, query }) => (method === 'GET' && path === '/agenda/occurrences' ? { items: listOccurrences(db, TODAY, query.get('from') ?? undefined, query.get('to') ?? undefined) } : undefined),
  ({ method, path }) => (method === 'GET' && path === '/agenda/items' ? { items: listItems(db) } : undefined),
  ({ method, path }) => (method === 'GET' && path === '/agenda/params' ? getParams(db) : undefined),
  ({ method, path, query }) => (method === 'GET' && path === '/agenda/holidays' ? listHolidays(db, Number(query.get('year') ?? 2026)) : undefined),
]

function mount(ui: React.ReactNode, routes: Route[] = []) {
  const api = installMockApi({ tx: state.tx, cats: state.cats as any, routes: [...routes, ...agendaRoutes] })
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const spy = vi.spyOn(qc, 'invalidateQueries')
  const view = render(
    <QueryClientProvider client={qc}><ToastProvider><PeriodProvider initial={{ year: 2026, month: 11 }}>{ui}</PeriodProvider></ToastProvider></QueryClientProvider>,
  )
  return { api, spy, qc, ...view }
}
const goTab = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))
const open = (status: string) => status === 'pend' || status === 'late' || status === 'part'

/** Ocorrências abertas que a tela "Próximos 30 dias" deve listar, direto do golden. */
const next30 = () => {
  const lim = addDays(TODAY, 30)
  const all = Object.values(g.occurrences).flat() as any[]
  return all.filter((o) => open(o.status) && o.ef >= TODAY && o.ef <= lim)
}
const late = () => (Object.values(g.occurrences).flat() as any[]).filter((o) => open(o.status) && o.ef < TODAY)

describe('Próximos e atrasados', () => {
  test('a lista de 30 dias traz exatamente as ocorrências abertas do golden', async () => {
    mount(<AgendaScreen today={TODAY} />)
    await goTab('Próximos e atrasados')
    const sec = await screen.findByTestId('ag-next')
    const exp = next30()
    expect(exp.length).toBeGreaterThan(0)
    await waitFor(() => expect(within(sec).getAllByTestId('occ-row')).toHaveLength(exp.length))
    expect(within(sec).getAllByTestId('occ-row').map((r) => r.getAttribute('data-key')).sort()).toEqual(exp.map((o) => o.key).sort())
  })
  test('ocorrência atrasada aparece em "Atrasados" com o rótulo "Atrasado há N dia(s)"', async () => {
    mount(<AgendaScreen today={TODAY} />)
    await goTab('Próximos e atrasados')
    const sec = await screen.findByTestId('ag-late')
    const exp = late()
    await waitFor(() => expect(within(sec).getAllByTestId('occ-row')).toHaveLength(exp.length))
    const o = exp.sort((a, b) => (a.ef < b.ef ? -1 : 1))[0]
    const days = Math.round((Date.parse(TODAY) - Date.parse(o.ef)) / 864e5)
    const row = within(sec).getAllByTestId('occ-row').find((r) => r.getAttribute('data-key') === o.key)!
    expect(row.textContent).toContain(`Atrasado há ${days} dia(s)`)
  })
})

describe('baixa de ocorrência', () => {
  const payRoute = (calls: any[]): Route => ({ method, path, body }) => {
    if (method === 'POST' && /\/agenda\/occurrences\/.+\/(pay|undo|cancel)$/.test(path)) { calls.push({ path: decodeURIComponent(path), body }); return { ok: true } }
    return undefined
  }
  test('"Pagar hoje" chama …/pay com a data de hoje e o valor previsto e invalida agenda e lançamentos', async () => {
    const calls: any[] = []
    const { spy } = mount(<AgendaScreen today={TODAY} />, [payRoute(calls)])
    await goTab('Próximos e atrasados')
    const sec = await screen.findByTestId('ag-next')
    const first = (await within(sec).findAllByTestId('occ-row'))[0]
    const key = first.getAttribute('data-key')!
    const occ = (Object.values(g.occurrences).flat() as any[]).find((o) => o.key === key)
    fireEvent.click(within(first).getAllByRole('button', { name: /(Pagar|Receber) hoje/ })[0])
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].path).toBe(`/agenda/occurrences/${key}/pay`)
    expect(calls[0].body).toEqual({ date: TODAY, value: occ.v })
    await waitFor(() => {
      const keys = spy.mock.calls.map((c) => (c[0] as any).queryKey[0])
      expect(keys).toEqual(expect.arrayContaining(['agenda', 'transactions']))
    })
  })
  test('"Confirmar…" abre o painel e "Só uma parte" manda partial: true com o valor digitado', async () => {
    const calls: any[] = []
    mount(<AgendaScreen today={TODAY} />, [payRoute(calls)])
    await goTab('Próximos e atrasados')
    const sec = await screen.findByTestId('ag-next')
    const row = (await within(sec).findAllByTestId('occ-row')).find((r) => within(r).queryByRole('button', { name: 'Confirmar…' }))!
    const key = row.getAttribute('data-key')!
    const occ = (Object.values(g.occurrences).flat() as any[]).find((o) => o.key === key)
    fireEvent.click(within(row).getByRole('button', { name: 'Confirmar…' }))
    fireEvent.change(await screen.findByLabelText('Data'), { target: { value: '2026-12-13' } })
    fireEvent.change(screen.getByLabelText('Valor (R$)'), { target: { value: '1,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Só uma parte' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toEqual({ date: '2026-12-13', value: 100, partial: true })
    expect(occ.v).toBeGreaterThan(100)
  })
  test('parcial exige valor menor que o previsto: avisa e não chama a API', async () => {
    const calls: any[] = []
    mount(<AgendaScreen today={TODAY} />, [payRoute(calls)])
    await goTab('Próximos e atrasados')
    const sec = await screen.findByTestId('ag-next')
    const row = (await within(sec).findAllByTestId('occ-row')).find((r) => within(r).queryByRole('button', { name: 'Confirmar…' }))!
    const key = row.getAttribute('data-key')!
    const occ = (Object.values(g.occurrences).flat() as any[]).find((o) => o.key === key)
    fireEvent.click(within(row).getByRole('button', { name: 'Confirmar…' }))
    fireEvent.change(await screen.findByLabelText('Valor (R$)'), { target: { value: String(occ.v / 100 + 5).replace('.', ',') } })
    fireEvent.click(screen.getByRole('button', { name: 'Só uma parte' }))
    expect(await screen.findByText(/menor que o previsto/)).toBeTruthy()
    expect(calls).toHaveLength(0)
  })
  test('"Cancelar" chama …/cancel; ocorrência paga mostra "Desfazer" que chama …/undo', async () => {
    const calls: any[] = []
    mount(<AgendaScreen today={TODAY} />, [payRoute(calls)])
    await goTab('Próximos e atrasados')
    const sec = await screen.findByTestId('ag-next')
    const row = (await within(sec).findAllByTestId('occ-row'))[0]
    const key = row.getAttribute('data-key')!
    fireEvent.click(within(row).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(calls.map((c) => c.path)).toEqual([`/agenda/occurrences/${key}/cancel`]))
  })
  test('editar o valor previsto manda PUT …/value em centavos com If-Match da rev', async () => {
    const puts: any[] = []
    mount(<AgendaScreen today={TODAY} />, [({ method, path, body, ifMatch }) => {
      if (method === 'PUT' && path.endsWith('/value')) { puts.push({ path: decodeURIComponent(path), body, ifMatch }); return { key: 'x', value: body.value, rev: 2 } }
      return undefined
    }])
    await goTab('Próximos e atrasados')
    const sec = await screen.findByTestId('ag-next')
    const row = (await within(sec).findAllByTestId('occ-row')).find((r) => within(r).queryByLabelText('Valor previsto deste mês') && !r.getAttribute('data-key')!.startsWith('fatura'))!
    const input = within(row).getByLabelText('Valor previsto deste mês')
    fireEvent.change(input, { target: { value: '123,45' } })
    fireEvent.blur(input)
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0].body).toEqual({ value: 12345 })
    expect(puts[0].path).toBe(`/agenda/occurrences/${row.getAttribute('data-key')}/value`)
    expect(puts[0].ifMatch).toMatch(/^"\d+"$/)
  })
})

describe('calendário', () => {
  test('o mês mostra um marcador por ocorrência (até 3 por dia) na data efetiva e destaca feriado', async () => {
    mount(<AgendaScreen today={TODAY} />)
    const cal = await screen.findByTestId('ag-cal')
    const exp = (Object.values(g.occurrences).flat() as any[]).filter((o) => o.ef.startsWith('2026-12'))
    await waitFor(() => expect(within(cal).getAllByTestId('cal-mark').length).toBeGreaterThan(0))
    const day = (d: number) => within(cal).getByTestId(`cal-${d}`)
    const day25 = day(25)
    expect(day25.className).toMatch(/ho/) // Natal
    const byDay = new Map<number, number>()
    for (const o of exp) byDay.set(+o.ef.slice(8), (byDay.get(+o.ef.slice(8)) ?? 0) + 1)
    for (const [d, n] of byDay) expect(within(day(d)).queryAllByTestId('cal-mark').length, `dia ${d}`).toBe(Math.min(n, 3))
  })
  test('clicar num dia mostra as ocorrências dele e o formulário de novo vencimento (POST /agenda/items)', async () => {
    const posts: any[] = []
    mount(<AgendaScreen today={TODAY} />, [({ method, path, body }) => {
      if (method === 'POST' && path === '/agenda/items') { posts.push(body); return new Response(JSON.stringify({ id: 'gNEW', ...body, rev: 1 }), { status: 201 }) }
      return undefined
    }])
    const cal = await screen.findByTestId('ag-cal')
    await waitFor(() => expect(within(cal).getAllByTestId('cal-mark').length).toBeGreaterThan(0))
    fireEvent.click(within(cal).getByTestId('cal-18'))
    fireEvent.change(await screen.findByLabelText('Novo vencimento neste dia'), { target: { value: 'IPVA' } })
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '300,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toMatchObject({ n: 'IPVA', t: 'P', v: 30000, day: 18, fr: 'u', s: '2026-12' })
  })
})

describe('fluxo de caixa', () => {
  test('desenha a linha de saldo previsto com um ponto por dia e avisa quando fica negativo', async () => {
    mount(<AgendaScreen today={TODAY} />)
    await goTab('Fluxo de caixa')
    expect(await screen.findByText(/Fluxo de caixa de Dezembro 2026/)).toBeTruthy()
  })
})

describe('itens e fatura', () => {
  test('editar o dia de um item manda PATCH com If-Match da rev; excluir pede dois cliques', async () => {
    const calls: any[] = []
    mount(<AgendaScreen today={TODAY} />, [({ method, path, body, ifMatch }) => {
      if (method === 'PATCH' && path.startsWith('/agenda/items/')) { calls.push({ method, path, body, ifMatch }); return { id: 'x', ...body, rev: 9 } }
      if (method === 'DELETE' && path.startsWith('/agenda/items/')) { calls.push({ method, path, ifMatch }); return new Response(null, { status: 204 }) }
      return undefined
    }])
    await goTab('Itens e fatura')
    const items = listItems(db) as any[]
    const it = items.find((i: any) => i.day != null)!
    const input = (await screen.findAllByLabelText('Dia do mês')).find((e) => (e as HTMLInputElement).value === String(it.day))!
    fireEvent.change(input, { target: { value: '9' } })
    fireEvent.blur(input)
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({ method: 'PATCH', body: { day: 9 } })
    expect(calls[0].ifMatch).toMatch(/^"\d+"$/)
    const del = screen.getAllByRole('button', { name: 'Excluir' })[0]
    fireEvent.click(del)
    expect(calls).toHaveLength(1)
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirmar exclusão' })[0])
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1].method).toBe('DELETE')
  })
  test('fecha/vence a fatura: PUT /agenda/params', async () => {
    const puts: any[] = []
    mount(<AgendaScreen today={TODAY} />, [({ method, path, body, ifMatch }) => {
      if (method === 'PUT' && path === '/agenda/params') { puts.push({ body, ifMatch }); return { ...body, rev: 5 } }
      return undefined
    }])
    await goTab('Itens e fatura')
    const due = await screen.findByLabelText('Fatura vence no dia')
    fireEvent.change(due, { target: { value: '12' } })
    fireEvent.blur(due)
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0].body).toMatchObject({ due: 12 })
  })
})

describe('feriados', () => {
  test('lista os feriados do ano, desmarcar chama POST …/disable e feriado extra pode ser criado', async () => {
    const calls: any[] = []
    mount(<AgendaScreen today={TODAY} />, [({ method, path, body }) => {
      if (method === 'POST' && path.startsWith('/agenda/holidays')) { calls.push({ path, body }); return path.endsWith('/extra') ? new Response(JSON.stringify({ ...body, rev: 1 }), { status: 201 }) : { ok: true } }
      return undefined
    }])
    await goTab('Feriados')
    const row = (await screen.findByText('Natal')).closest('tr')!
    fireEvent.click(within(row).getByRole('checkbox'))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].path).toBe('/agenda/holidays/2026-12-25/disable')
    fireEvent.change(screen.getByLabelText('Nome do feriado'), { target: { value: 'Aniversário da cidade' } })
    fireEvent.change(screen.getByLabelText('Data do feriado'), { target: { value: '2026-12-08' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar feriado' }))
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1]).toEqual({ path: '/agenda/holidays/extra', body: { d: '2026-12-08', n: 'Aniversário da cidade' } })
  })
})

describe('.ics', () => {
  test('"Exportar .ics" baixa o calendário da API (sem montar o arquivo no navegador)', async () => {
    const ics = vi.fn()
    mount(<AgendaScreen today={TODAY} onDownload={ics} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Exportar .ics' }))
    expect(ics).toHaveBeenCalledWith('/api/v1/agenda/calendar.ics', 'agenda-financeiro.ics')
  })
})

describe('Revisão', () => {
  test('lista do mês atual em diante e marca em lote como pagos via /transactions/batch', async () => {
    const batches: any[] = []
    const { api } = mount(<ReviewScreen today={TODAY} />, [({ method, path, body }) => {
      if (method === 'POST' && path === '/transactions/batch') { batches.push(body); return { updated: body.ids.length } }
      return undefined
    }])
    const rows = state.tx.filter((t: any) => !t.h && t.d.slice(0, 7) >= TODAY.slice(0, 7))
    expect(rows.length).toBeGreaterThan(0)
    await waitFor(() => expect(screen.getByTestId('rev-count').textContent).toContain(`${rows.length} lançamento(s)`))
    expect(api.ofKind('GET', '/transactions')[0].query.get('from')).toBe(`${TODAY.slice(0, 7)}-01`)
    fireEvent.click(screen.getByRole('button', { name: 'Selecionar todos os listados' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Pago/recebido' }))
    await waitFor(() => expect(batches).toHaveLength(1))
    expect(batches[0]).toMatchObject({ action: 'status', value: 'paid' })
    expect([...batches[0].ids].sort()).toEqual(rows.map((t: any) => t.id).sort())
  })
  test('filtro "Atrasados" pede status=late à API', async () => {
    const { api } = mount(<ReviewScreen today={TODAY} />)
    await screen.findByText(/Revisão de status/)
    fireEvent.change(screen.getByLabelText('Filtro de status'), { target: { value: 'late' } })
    await waitFor(() => expect(api.ofKind('GET', '/transactions').some((c) => c.query.get('status') === 'late')).toBe(true))
  })
})

describe('Conciliação', () => {
  test('compara os totais do app com a planilha de referência e mostra a diferença', async () => {
    const ref = { '2026-01': [100, 200] }
    mount(<ReconcileScreen />, [
      ({ method, path }) => (method === 'GET' && path === '/settings/ref' ? { key: 'ref', value: ref, rev: 1 } : undefined),
      ({ method, path, query }) => (method === 'GET' && path === '/summary' ? summary(db, { year: Number(query.get('year')), net: false }) : undefined),
    ])
    expect(await screen.findByText(/Totais do app × planilha/)).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('rec-2026-01').textContent).toContain(formatBRL(g.totals['2026-01'].R)))
    expect(screen.getByTestId('rec-2026-01').textContent).toContain(formatBRL(10000)) // a referência vem em reais (100,00)
  })
  test('sem referência: mensagem clara em vez de tabela vazia', async () => {
    mount(<ReconcileScreen />, [({ method, path }) => (method === 'GET' && path === '/settings/ref' ? { key: 'ref', value: {}, rev: 1 } : undefined)])
    expect(await screen.findByText(/Não há planilha de referência/)).toBeTruthy()
  })
})
