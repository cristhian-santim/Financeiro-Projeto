// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Tx } from '@/domain/types'
import { PATCH as patchTx } from '@/app/api/v1/transactions/[id]/route'
import { createTestDb, setDbForTests } from '@/server/db'
import { importState } from '@/server/import/importState'
import { CONFLICT_MESSAGE } from '@/ui/api'
import { makeClient } from '@/ui/queryClient'
import { PeriodProvider } from '@/ui/period/PeriodProvider'
import { ToastProvider } from '@/ui/shell/Toast'
import { patchCachedTx } from '@/ui/transactions/hooks'
import { TransactionsScreen } from '@/ui/transactions/TransactionsScreen'
import { FIXTURE, TODAY, call, params } from '../helpers/api'
import { installMockApi } from '../helpers/mockApi'
import { realRoutes } from '../helpers/realApi'
import { createToken } from '@/server/auth'

const SYSTEM_NOW = Date.parse('2026-12-14T12:00:00Z')
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: SYSTEM_NOW }) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

function mount(client: QueryClient, month = 2) {
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <PeriodProvider initial={{ year: 2026, month }}><TransactionsScreen today={TODAY} /></PeriodProvider>
      </ToastProvider>
    </QueryClientProvider>,
  )
}
const tx = (o: Partial<Tx> & { id: string }): Tx => ({ d: '2026-03-10', s: 'Compra', t: 'D', c: 'Alimentação', v: 1000, pe: 'Casa', fp: '', ...o })
const rowOf = (text: string) => screen.getByText(text).closest('[data-id]') as HTMLElement
const real = () => {
  const db = createTestDb()
  setDbForTests(db)
  importState(db, FIXTURE)
  const other = createToken(db, 'outro-app')
  const api = installMockApi({ tx: [], routes: [realRoutes(db)] })
  return { db, other, api }
}

describe('dado de outro cliente aparece ao voltar para a janela', () => {
  test('lançamento alterado por outro app: ao focar a aba (e passados 15 s) a tela mostra o valor novo', async () => {
    process.env.FINANCEIRO_TODAY = TODAY
    const { db, other } = real()
    const row = db.$client.prepare("select id, s, rev from transactions where d like '2026-03%' and (h is null or h = 0) and t = 'D' limit 1").get() as { id: string; s: string; rev: number }
    mount(makeClient())
    await screen.findByText(row.s)
    // outro cliente renomeia o lançamento direto pela API
    const r = await patchTx(call('PATCH', '/x', other, { body: { s: 'Renomeado pelo outro app' }, ifMatch: row.rev }), params({ id: row.id }))
    expect(r.status).toBe(200)
    expect(screen.queryByText('Renomeado pelo outro app')).toBeNull() // ainda é o dado em cache
    vi.setSystemTime(SYSTEM_NOW + 16_000) // passou o staleTime de 15 s
    await act(async () => { window.dispatchEvent(new Event('visibilitychange')) })
    expect(await screen.findByText('Renomeado pelo outro app')).toBeTruthy()
  })

  test('antes dos 15 s o dado ainda vale: focar a aba não refaz a busca', async () => {
    process.env.FINANCEIRO_TODAY = TODAY
    const { api } = real()
    mount(makeClient())
    await screen.findByTestId('sumline')
    await waitFor(() => expect(api.ofKind('GET', '/transactions').length).toBeGreaterThan(0))
    const before = api.calls.length
    vi.setSystemTime(SYSTEM_NOW + 5_000)
    await act(async () => { window.dispatchEvent(new Event('visibilitychange')) })
    await act(async () => { await Promise.resolve() })
    expect(api.calls.length).toBe(before)
  })
})

describe('atualização otimista com reversão', () => {
  test('o status muda na hora; se a API responde 409, volta ao valor anterior e avisa', async () => {
    // o PATCH fica pendurado até a gente soltar, para ver o estado otimista
    let release!: (r: Response) => void
    const gate = new Promise<Response>((res) => { release = res })
    const hold = ({ method, path }: { method: string; path: string }) => (method === 'PATCH' && path === '/transactions/p1' ? gate : undefined)
    installMockApi({ tx: [tx({ id: 'p1', s: 'Aluguel', ps: 'pend', d: '2026-12-20' })], routes: [hold as never] })
    mount(makeClient(), 11)
    const tagOf = () => within(rowOf('Aluguel')).getAllByRole('button').find((b) => b.className.includes('tag'))!
    await screen.findByText('Aluguel')
    const tag = tagOf()
    const before = tag.textContent!
    expect(before).not.toBe('Pago')
    fireEvent.click(tag)
    // otimista: já aparece como pago, antes de a API responder
    await waitFor(() => expect(tagOf().textContent).toBe('Pago'))
    release(new Response(JSON.stringify({ error: { code: 'conflict', message: 'O registro foi alterado por outro cliente.' } }), { status: 409, headers: { 'content-type': 'application/json' } }))
    // 409: reverte e avisa
    expect(await screen.findByText(CONFLICT_MESSAGE)).toBeTruthy()
    await waitFor(() => expect(tagOf().textContent).toBe(before))
    expect(CONFLICT_MESSAGE).toBe('Alguém alterou este registro; recarregamos.')
  })

  test('patchCachedTx: aplica o patch só ao lançamento certo, null apaga o campo e a função devolvida restaura', () => {
    const qc = new QueryClient()
    const key = ['transactions', { x: 1 }]
    const data = { pageParams: [undefined], pages: [{ nextCursor: null, items: [{ ...tx({ id: 'a', ps: 'pend', pd: '2026-01-01' }), rev: 1 }, { ...tx({ id: 'b' }), rev: 1 }] }] }
    qc.setQueryData(key, data)
    const undo = patchCachedTx(qc, 'a', { ps: null, pd: '2026-12-14', s: 'Novo' })
    const now = (qc.getQueryData(key) as typeof data).pages[0].items
    expect(now[0]).toMatchObject({ id: 'a', s: 'Novo', pd: '2026-12-14' })
    expect('ps' in now[0]).toBe(false)
    expect(now[1]).toBe(data.pages[0].items[1]) // o outro mantém a mesma referência (sem rerenderizar a linha)
    undo()
    expect(qc.getQueryData(key)).toEqual(data)
  })

  test('uma lista que não é paginada, ou vazia, não quebra o patch otimista', () => {
    const qc = new QueryClient()
    qc.setQueryData(['transactions', 'outra'], { items: [] })
    expect(() => patchCachedTx(qc, 'a', { s: 'x' })()).not.toThrow()
  })
})
