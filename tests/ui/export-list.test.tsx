// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as XLSX from 'xlsx'
import type { Tx } from '@/domain/types'
import { PeriodProvider } from '@/ui/period/PeriodProvider'
import { ToastProvider } from '@/ui/shell/Toast'
import { TransactionsScreen } from '@/ui/transactions/TransactionsScreen'
import { listRows, LIST_HEADER } from '@/ui/data/exportList'
import { installMockApi } from '../helpers/mockApi'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
const TODAY = '2026-12-14'
const tx = (o: Partial<Tx> & { id: string }): Tx => ({ d: '2026-03-10', s: 'Compra', t: 'D', c: 'Alimentação', v: 1000, pe: 'Casa', fp: '', ...o })

describe('listRows (a lista filtrada como no expList do app antigo)', () => {
  test('cabeçalho, ordem por data, valor em reais, tipo, pessoa padrão Casa e nome do status', () => {
    const r = listRows([
      tx({ id: 'b', d: '2026-03-12', s: 'Salário', t: 'R', c: 'Salário V', v: 500000, pe: '' }),
      tx({ id: 'a', d: '2026-03-10', s: 'Mercado', v: 12345, fp: 'Cartão', ps: 'pend' }),
      tx({ id: 'c', d: '2026-03-11', s: 'Luz', v: 9000, ps: 'cancel' }),
    ], TODAY)
    expect(LIST_HEADER).toEqual(['Data', 'Descrição', 'Tipo', 'Categoria', 'Pessoa', 'Pagamento', 'Valor', 'Status'])
    expect(r).toEqual([
      ['10/03/2026', 'Mercado', 'Despesa', 'Alimentação', 'Casa', 'Cartão', 123.45, 'Atrasado'],
      ['11/03/2026', 'Luz', 'Despesa', 'Alimentação', 'Casa', '', 90, 'Cancelado'],
      ['12/03/2026', 'Salário', 'Receita', 'Salário V', 'Casa', '', 5000, 'Recebido'],
    ])
  })
})

describe('botão Exportar lista', () => {
  test('baixa Lancamentos-filtrados.xlsx só com o que a lista mostra (filtro aplicado)', async () => {
    installMockApi({ tx: [tx({ id: 'a', s: 'Mercado', v: 4590 }), tx({ id: 'b', s: 'Padaria', v: 1500 }), tx({ id: 'c', s: 'Salário', t: 'R', c: 'Salário V', v: 100000 })] })
    let blob: Blob | undefined, name = ''
    URL.createObjectURL = (b: Blob) => { blob = b; return 'blob:x' }
    URL.revokeObjectURL = () => {}
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { name = this.download })
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={qc}><ToastProvider><PeriodProvider initial={{ year: 2026, month: 2 }}><TransactionsScreen today={TODAY} /></PeriodProvider></ToastProvider></QueryClientProvider>)
    await screen.findByText('Mercado')
    fireEvent.click(screen.getByRole('button', { name: 'Despesas' }))
    await waitFor(() => expect(screen.queryByText('Salário')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Exportar lista' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(name).toBe('Lancamentos-filtrados.xlsx')
    const wb = XLSX.read(new Uint8Array(await blob!.arrayBuffer()), { type: 'array' })
    expect(wb.SheetNames).toEqual(['Lançamentos'])
    const rows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets['Lançamentos'], { header: 1 })
    expect(rows[0]).toEqual(LIST_HEADER)
    expect(rows.slice(1).map((r) => r[1]).sort()).toEqual(['Mercado', 'Padaria'])
    click.mockRestore()
  })
  test('lista vazia: avisa e não baixa', async () => {
    installMockApi({ tx: [] })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={qc}><ToastProvider><PeriodProvider initial={{ year: 2026, month: 2 }}><TransactionsScreen today={TODAY} /></PeriodProvider></ToastProvider></QueryClientProvider>)
    await screen.findByText('Nada por aqui')
    fireEvent.click(screen.getByRole('button', { name: 'Exportar lista' }))
    expect(await screen.findByText('Nenhum lançamento na lista para exportar.')).toBeTruthy()
    expect(click).not.toHaveBeenCalled()
    click.mockRestore()
  })
})
