import { txStatus } from '@/domain/status'
import type { Tx } from '@/domain/types'
import { fdt } from '@/ui/format'

export const LIST_HEADER = ['Data', 'Descrição', 'Tipo', 'Categoria', 'Pessoa', 'Pagamento', 'Valor', 'Status']
const STATUS = { paid: 'Pago', pend: 'Pendente', late: 'Atrasado', part: 'Parcial', cancel: 'Cancelado' } as const

/** Linhas da planilha "Exportar lista" (`expList` do app antigo): ordenadas por data, valor em reais. */
export function listRows(items: Tx[], today: string): (string | number)[][] {
  return [...items]
    .sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0))
    .map((t) => {
      const st = txStatus(t, today)
      return [fdt(t.d), t.s, t.t === 'R' ? 'Receita' : 'Despesa', t.c, t.pe || 'Casa', t.fp || '', t.v / 100, t.t === 'R' && st === 'paid' ? 'Recebido' : STATUS[st]]
    })
}

/** Monta o .xlsx da lista (SheetJS carregado só aqui, sob demanda). */
export async function listWorkbook(items: Tx[], today: string): Promise<Uint8Array> {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const w = XLSX.utils.aoa_to_sheet([LIST_HEADER, ...listRows(items, today)])
  w['!cols'] = [{ wch: 11 }, { wch: 32 }, { wch: 9 }, { wch: 22 }, { wch: 10 }, { wch: 11 }, { wch: 12 }, { wch: 11 }]
  XLSX.utils.book_append_sheet(wb, w, 'Lançamentos')
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }))
}
