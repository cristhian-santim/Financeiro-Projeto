import * as XLSX from 'xlsx'
import { occurrenceStatus, occurrencesRange } from '@/domain/agenda'
import { holidays, weekday, ymf, ymi } from '@/domain/dates'
import { paidAmount } from '@/domain/status'
import type { Cents } from '@/domain/money'
import type { Tx } from '@/domain/types'
import type { Db } from '@/server/db'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'

const MN = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const reais = (c: Cents) => c / 100
const fdt = (s?: string | null) => (s ? `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—')
const utc = (s: string) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)))
const statusOf = (t: Tx) => ({ pend: 'Pendente', part: 'Parcial', cancel: 'Cancelado' } as Record<string, string>)[t.ps ?? ''] || (t.t === 'R' ? 'Recebido' : 'Pago')
const monthly = (a: Tx[], t: 'R' | 'D') => MN.map((_, i) => reais(a.filter((x) => +x.d.slice(5, 7) - 1 === i && x.t === t).reduce((s, x) => s + x.v, 0)))

/** Planilha do app antigo (`exp()`): mesmas abas e colunas, valores em reais. */
export function buildXlsx(db: Db, today: string): Buffer {
  const st = readState(db)
  if (!st.tx.length) throw new HttpError(409, 'empty', 'Ainda não há lançamentos para exportar.')
  const all = [...st.tx].sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0))
  const a = all.filter((t) => !t.h)
  const hh = all.filter((t) => t.h)
  const wb = XLSX.utils.book_new()

  const sheet = (list: Tx[], name: string) => {
    const w = XLSX.utils.aoa_to_sheet(
      [
        ['Data', 'Mês', 'Descrição', 'Tipo', 'Categoria', 'Receita', 'Despesa', 'Pessoa', 'Pagamento', 'Status', 'Data do pagamento', 'Valor pago', 'Item original', 'Data simbólica'],
        ...list.map((t) => [utc(t.d), MN[+t.d.slice(5, 7) - 1].toUpperCase(), t.s, t.t === 'R' ? 'Receita' : 'Despesa', t.c, t.t === 'R' ? reais(t.v) : null, t.t === 'D' ? reais(t.v) : null, t.pe || 'Casa', t.fp || '', statusOf(t), t.pd || '', reais(paidAmount(t)), t.it || '', t.sd ? 'Sim' : '']),
      ],
      { cellDates: true },
    )
    for (let r = 2; r <= list.length + 1; r++) {
      if (w['A' + r]) w['A' + r].z = 'dd/mm/yyyy'
      for (const c of ['F', 'G']) if (w[c + r]) w[c + r].z = '#,##0.00'
    }
    w['!cols'] = [{ wch: 11 }, { wch: 6 }, { wch: 30 }, { wch: 9 }, { wch: 22 }, { wch: 12 }, { wch: 12 }]
    XLSX.utils.book_append_sheet(wb, w, name)
  }
  sheet(a, 'Lançamentos')
  if (hh.length) sheet(hh, 'Histórico diário (planilhas)')

  const yms = [...new Set(a.map((t) => t.d.slice(0, 7)))]
  const w2 = XLSX.utils.aoa_to_sheet([['Ano', 'Mês', 'Receitas', 'Despesas', 'Saldo'], ...yms.map((k) => {
    const b = a.filter((t) => t.d.startsWith(k))
    const r = b.filter((t) => t.t === 'R').reduce((s, t) => s + t.v, 0)
    const d = b.filter((t) => t.t === 'D').reduce((s, t) => s + t.v, 0)
    return [+k.slice(0, 4), MN[+k.slice(5) - 1], reais(r), reais(d), reais(r - d)]
  })])
  w2['!cols'] = [{ wch: 7 }, { wch: 7 }, { wch: 13 }, { wch: 13 }, { wch: 13 }]
  XLSX.utils.book_append_sheet(wb, w2, 'Resumo mensal')

  const rows: (string | number)[][] = [['Ano', 'Tipo', 'Categoria', ...MN, 'Total']]
  for (const y of new Set(a.map((t) => t.d.slice(0, 4)))) {
    for (const t of ['R', 'D'] as const) {
      const b = a.filter((x) => x.d.startsWith(y) && x.t === t)
      for (const c of new Set(b.map((x) => x.c))) {
        const v = monthly(b.filter((x) => x.c === c), t)
        rows.push([+y, t === 'R' ? 'Receita' : 'Despesa', c, ...v, v.reduce((s, z) => s + z, 0)])
      }
    }
  }
  const w3 = XLSX.utils.aoa_to_sheet(rows)
  w3['!cols'] = [{ wch: 7 }, { wch: 9 }, { wch: 22 }]
  XLSX.utils.book_append_sheet(wb, w3, 'Por categoria')

  const eb: (string | number)[][] = [['Mês', 'Categoria', 'Esperado']]
  for (const k of Object.keys(st.bud).sort()) for (const [c, v] of Object.entries(st.bud[k])) eb.push([k, c, reais(v)])
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(eb), 'Esperado')

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Descrição', 'Categoria', 'Valor da parcela', 'Nº de parcelas', 'Mensalidade', '1ª parcela', 'Fim'], ...st.cards.map((p) => [p.s, p.c, reais(p.v), p.m ? '' : p.n, p.m ? 'Sim' : 'Não', p.d, p.e || ''])]), 'Cartão')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Pessoa', 'Data', 'Tipo', 'Valor', 'Descrição'], ...st.dev.map((x) => [x.w, x.d, x.t === 'e' ? 'Emprestei' : 'Recebi', reais(x.v), x.s])]), 'A receber')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Tipo', 'Data', 'Valor', 'Observação'], ...(st.loan?.aportes ?? []).map((x) => ['Aporte', x.d, reais(x.v), x.s]), ...(st.loan?.pag ?? []).map((x) => ['Pagamento', x.d, reais(x.v), x.s]), [], ['Taxa ao mês (%)', st.loan?.rate ?? '']]), 'Empréstimos')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Pessoa', 'Descrição', 'Valor', 'Regra', 'Categoria'], ...st.rb.map((r) => [r.w, r.s, reais(r.v), r.c ? 'segue o cartão' : r.m ? 'mensal' : `${r.n} parcelas`, r.k || ''])]), 'Reembolsos')

  const ag = st.ag
  if (ag) {
    const label: Record<string, string> = { paid: 'Pago/Recebido', cancel: 'Cancelado', late: 'Atrasado', pend: 'Pendente', part: 'Parcial' }
    const occs = occurrencesRange(ag.start, ymf(ymi(today.slice(0, 7)) + 12), ag, st.cards)
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Item', 'Tipo', 'Categoria', 'Data nominal', 'Data efetiva', 'Valor', 'Status', 'Data da baixa'],
      ...occs.map((o) => [o.it.n, o.it.t === 'R' ? 'Receber' : 'Pagar', o.it.c, fdt(o.nom), fdt(o.ef), reais(o.v), label[occurrenceStatus(o, today)], typeof o.st?.d === 'string' ? fdt(o.st.d) : '']),
    ]), 'Agenda')
    const years = [...new Set([...st.tx.map((t) => +t.d.slice(0, 4)), +today.slice(0, 4), +today.slice(0, 4) + 1])].sort()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Data', 'Dia', 'Feriado', 'Ativo como dia não útil'],
      ...years.flatMap((y) => holidays(y).map((x) => [fdt(x.d), WD[weekday(x.d)], x.n, ag.hol.off[x.d] ? 'Não' : 'Sim'])),
      ...ag.hol.extra.map((x) => [fdt(x.d), WD[weekday(x.d)], `${x.n} (cadastrado)`, 'Sim']),
    ]), 'Feriados')
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Data e hora', 'Item', 'De', 'Para', 'Detalhe'],
    ...(st.log as { t: number; n: string; a?: string; b?: string; x?: string }[]).map((x) => [new Date(x.t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), x.n, x.a ?? '', x.b ?? '', x.x || '']),
  ]), 'Histórico de status')

  return XLSX.write(wb, { bookType: 'xlsx', type: 'buffer', cellDates: true }) as Buffer
}
