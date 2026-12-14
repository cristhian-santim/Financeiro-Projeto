import { occurrenceStatus, occurrencesRange } from '@/domain/agenda'
import { holidays, weekday, ymf, ymi } from '@/domain/dates'
import { paidAmount } from '@/domain/status'
import type { Cents } from '@/domain/money'
import type { Tx } from '@/domain/types'
import { prepared, type Db } from '@/server/db'
import { HttpError } from '@/server/http'
import { readState } from '@/server/import/readState'
import { xlsxChunks, type Cell, type SheetDef } from './sheet'
import { txBatches } from './txBatches'

const MN = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const reais = (c: Cents) => c / 100
const fdt = (s?: string | null) => (s ? `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—')
const statusOf = (t: Tx) => ({ pend: 'Pendente', part: 'Parcial', cancel: 'Cancelado' } as Record<string, string>)[t.ps ?? ''] || (t.t === 'R' ? 'Recebido' : 'Pago')

/** Totais que se acumulam enquanto a aba de lançamentos sai, e alimentam "Resumo mensal" e "Por categoria". */
type Acc = {
  months: Map<string, { R: Cents; D: Cents }>
  years: string[]
  cats: Map<string, Map<string, Cents[]>>
  txYears: Set<number>
}

/**
 * Planilha do app antigo (`exp()`): mesmas abas e colunas, valores em reais. Os lançamentos são lidos em lotes e a
 * pasta é escrita em fluxo, então o pico de memória não cresce com o número de lançamentos.
 * Lança 409 (antes de começar a responder) se não há lançamentos.
 */
export function buildXlsx(db: Db, today: string): AsyncGenerator<Buffer> {
  if (!prepared(db, 'select 1 from transactions limit 1').get()) throw new HttpError(409, 'empty', 'Ainda não há lançamentos para exportar.')
  const hasHidden = !!prepared(db, 'select 1 from transactions where h = 1 limit 1').get()
  const st = readState(db, { tx: false })
  const acc: Acc = { months: new Map(), years: [], cats: new Map(), txYears: new Set() }

  const txRow = (t: Tx): Cell[] => [
    { date: t.d }, MN[+t.d.slice(5, 7) - 1].toUpperCase(), t.s, t.t === 'R' ? 'Receita' : 'Despesa', t.c,
    t.t === 'R' ? { money: reais(t.v) } : null, t.t === 'D' ? { money: reais(t.v) } : null,
    t.pe || 'Casa', t.fp || '', statusOf(t), t.pd || '', reais(paidAmount(t)), t.it || '', t.sd ? 'Sim' : '',
  ]
  const TX_HEAD = ['Data', 'Mês', 'Descrição', 'Tipo', 'Categoria', 'Receita', 'Despesa', 'Pessoa', 'Pagamento', 'Status', 'Data do pagamento', 'Valor pago', 'Item original', 'Data simbólica']
  const TX_WIDTHS = [11, 6, 30, 9, 22, 12, 12]

  function* txRows(hidden: boolean): Generator<Cell[]> {
    yield TX_HEAD
    for (const batch of txBatches(db, { hidden, byDate: true })) {
      for (const t of batch) {
        yield txRow(t)
        const y = t.d.slice(0, 4)
        acc.txYears.add(+y)
        if (hidden) continue
        const ym = t.d.slice(0, 7)
        const m = acc.months.get(ym) ?? { R: 0, D: 0 }
        m[t.t] += t.v
        acc.months.set(ym, m)
        if (!acc.years.includes(y)) acc.years.push(y)
        const byC = acc.cats.get(`${y}|${t.t}`) ?? new Map<string, Cents[]>()
        const arr = byC.get(t.c) ?? Array(12).fill(0)
        arr[+t.d.slice(5, 7) - 1] += t.v
        byC.set(t.c, arr)
        acc.cats.set(`${y}|${t.t}`, byC)
      }
    }
  }

  const sheets: SheetDef[] = [{ name: 'Lançamentos', widths: TX_WIDTHS, rows: txRows(false) }]
  if (hasHidden) sheets.push({ name: 'Histórico diário (planilhas)', widths: TX_WIDTHS, rows: txRows(true) })

  sheets.push({
    name: 'Resumo mensal', widths: [7, 7, 13, 13, 13],
    rows: (function* () {
      yield ['Ano', 'Mês', 'Receitas', 'Despesas', 'Saldo']
      for (const [k, v] of acc.months) yield [+k.slice(0, 4), MN[+k.slice(5) - 1], reais(v.R), reais(v.D), reais(v.R - v.D)]
    })(),
  })
  sheets.push({
    name: 'Por categoria', widths: [7, 9, 22],
    rows: (function* () {
      yield ['Ano', 'Tipo', 'Categoria', ...MN, 'Total']
      for (const y of acc.years) {
        for (const t of ['R', 'D'] as const) {
          for (const [c, arr] of acc.cats.get(`${y}|${t}`) ?? []) yield [+y, t === 'R' ? 'Receita' : 'Despesa', c, ...arr.map(reais), reais(arr.reduce((s, z) => s + z, 0))]
        }
      }
    })(),
  })
  sheets.push({
    name: 'Esperado',
    rows: (function* () {
      yield ['Mês', 'Categoria', 'Esperado']
      for (const k of Object.keys(st.bud).sort()) for (const [c, v] of Object.entries(st.bud[k])) yield [k, c, reais(v)]
    })(),
  })
  sheets.push({ name: 'Cartão', rows: [['Descrição', 'Categoria', 'Valor da parcela', 'Nº de parcelas', 'Mensalidade', '1ª parcela', 'Fim'], ...st.cards.map((p): Cell[] => [p.s, p.c, reais(p.v), p.m ? '' : p.n, p.m ? 'Sim' : 'Não', p.d, p.e || ''])] })
  sheets.push({ name: 'A receber', rows: [['Pessoa', 'Data', 'Tipo', 'Valor', 'Descrição'], ...st.dev.map((x): Cell[] => [x.w, x.d, x.t === 'e' ? 'Emprestei' : 'Recebi', reais(x.v), x.s])] })
  sheets.push({ name: 'Empréstimos', rows: [['Tipo', 'Data', 'Valor', 'Observação'], ...(st.loan?.aportes ?? []).map((x): Cell[] => ['Aporte', x.d, reais(x.v), x.s]), ...(st.loan?.pag ?? []).map((x): Cell[] => ['Pagamento', x.d, reais(x.v), x.s]), [], ['Taxa ao mês (%)', st.loan?.rate ?? '']] })
  sheets.push({ name: 'Reembolsos', rows: [['Pessoa', 'Descrição', 'Valor', 'Regra', 'Categoria'], ...st.rb.map((r): Cell[] => [r.w, r.s, reais(r.v), r.c ? 'segue o cartão' : r.m ? 'mensal' : `${r.n} parcelas`, r.k || ''])] })

  const ag = st.ag
  if (ag) {
    const label: Record<string, string> = { paid: 'Pago/Recebido', cancel: 'Cancelado', late: 'Atrasado', pend: 'Pendente', part: 'Parcial' }
    sheets.push({
      name: 'Agenda',
      rows: (function* () {
        yield ['Item', 'Tipo', 'Categoria', 'Data nominal', 'Data efetiva', 'Valor', 'Status', 'Data da baixa']
        for (const o of occurrencesRange(ag.start, ymf(ymi(today.slice(0, 7)) + 12), ag, st.cards)) {
          yield [o.it.n, o.it.t === 'R' ? 'Receber' : 'Pagar', o.it.c, fdt(o.nom), fdt(o.ef), reais(o.v), label[occurrenceStatus(o, today)], typeof o.st?.d === 'string' ? fdt(o.st.d) : '']
        }
      })(),
    })
    sheets.push({
      name: 'Feriados',
      rows: (function* () {
        yield ['Data', 'Dia', 'Feriado', 'Ativo como dia não útil']
        const years = [...new Set([...acc.txYears, +today.slice(0, 4), +today.slice(0, 4) + 1])].sort()
        for (const y of years) for (const x of holidays(y)) yield [fdt(x.d), WD[weekday(x.d)], x.n, ag.hol.off[x.d] ? 'Não' : 'Sim']
        for (const x of ag.hol.extra) yield [fdt(x.d), WD[weekday(x.d)], `${x.n} (cadastrado)`, 'Sim']
      })(),
    })
  }
  sheets.push({
    name: 'Histórico de status',
    rows: (function* () {
      yield ['Data e hora', 'Item', 'De', 'Para', 'Detalhe']
      for (const x of st.log as { t: number; n: string; a?: string; b?: string; x?: string }[]) yield [new Date(x.t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), x.n, x.a ?? '', x.b ?? '', x.x || '']
    })(),
  })
  return xlsxChunks(sheets)
}
