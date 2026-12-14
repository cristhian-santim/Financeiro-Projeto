'use client'
import Link from 'next/link'
import { useCallback, useMemo, useState } from 'react'
import { addDays, effectiveDate, nominalDate, ymf, ymi } from '@/domain/dates'
import { parseMoney } from '@/domain/money'
import { apiFetch } from '@/ui/api'
import { centsToInput, localToday } from '@/ui/format'
import { useMonth, usePeriodActions, useYear } from '@/ui/period/PeriodProvider'
import { useCategories } from '@/ui/transactions/hooks'
import { useToast } from '@/ui/shell/Toast'
import { Calendar } from './Calendar'
import { Flow } from './Flow'
import { Holidays } from './Holidays'
import { Items } from './Items'
import { OccurrenceTable, type RowActions } from './OccurrenceRow'
import { useAgendaParams, useAgendaWrite, useCfg, useHolidays, useOccurrences, type Occ } from './hooks'

type Tab = 'cal' | 'lista' | 'fluxo' | 'itens' | 'fer'
const TABS: [Tab, string][] = [['cal', 'Calendário'], ['lista', 'Próximos e atrasados'], ['fluxo', 'Fluxo de caixa'], ['itens', 'Itens e fatura'], ['fer', 'Feriados']]
const isOpen = (o: Occ) => o.status === 'pend' || o.status === 'late' || o.status === 'part'

const download = (url: string, name: string) => {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
}

type Props = { today?: string; initialTab?: Tab; onDownload?: (url: string, filename: string) => void }

/** Agenda (`pAgenda`): calendário, próximos e atrasados, fluxo de caixa, itens da fatura e feriados. */
export function AgendaScreen({ today = localToday(), initialTab = 'cal', onDownload = download }: Props) {
  const year = useYear()
  const pm = useMonth()
  const setPeriod = usePeriodActions()
  const month = pm < 0 ? +today.slice(5, 7) - 1 : pm
  const ym = `${year}-${String(month + 1).padStart(2, '0')}`
  const [tab, setTab] = useState<Tab>(initialTab)
  const [confirming, setConfirming] = useState<Occ | null>(null)
  const [date, setDate] = useState(today)
  const [value, setValue] = useState('')
  const { toast } = useToast()
  const write = useAgendaWrite()
  const cfg = useCfg()
  const cats = useCategories().data ?? []

  const all = useOccurrences().data ?? []
  const range = useMemo(() => ({ from: ymf(ymi(ym) - 1), to: ymf(ymi(ym) + 1) }), [ym])
  const near = useOccurrences(range).data ?? []
  const hol = useHolidays(year).data
  const par = useAgendaParams().data

  const holiday = useCallback(
    (iso: string) => hol?.holidays.find((h) => h.d === iso && !h.off)?.n ?? hol?.extra.find((h) => h.d === iso)?.n ?? null,
    [hol],
  )
  const hcfg = useMemo(() => ({ off: Object.fromEntries((hol?.holidays ?? []).filter((h) => h.off).map((h) => [h.d, true])), extra: hol?.extra ?? [] }), [hol])
  const closeDay = par ? effectiveDate(nominalDate(ym, par.close), 'keep', hcfg) : ''

  const pay = (o: Occ, d: string, v: number, partial?: boolean) =>
    write(() => apiFetch(`/agenda/occurrences/${encodeURIComponent(o.key)}/pay`, { method: 'POST', body: { date: d, value: v, ...(partial ? { partial: true } : {}) } }), o.t === 'R' ? 'Recebimento registrado.' : 'Pagamento registrado.')
  const actions: RowActions = {
    today,
    // "Pagar hoje" e "Quitar o restante" dão baixa no valor previsto inteiro (como o `agQuick` do app antigo)
    onQuick: (o) => void pay(o, today, o.v),
    onConfirm: (o) => { setConfirming(o); setDate(today); setValue(centsToInput(o.v)) },
    onUndo: (o) => void write(() => apiFetch(`/agenda/occurrences/${encodeURIComponent(o.key)}/undo`, { method: 'POST' }), 'Baixa desfeita.'),
    onCancel: (o) => void write(() => apiFetch(`/agenda/occurrences/${encodeURIComponent(o.key)}/cancel`, { method: 'POST' }), 'Vencimento cancelado.'),
    onValue: (o, cents) => void write(() => apiFetch(`/agenda/occurrences/${encodeURIComponent(o.key)}/value`, { method: 'PUT', body: { value: cents }, rev: o.rev })),
  }

  const confirm = (partial: boolean) => {
    if (!confirming) return
    const v = parseMoney(value)
    if (!date || v === null || v < 0) return toast('Informe data e valor.')
    if (partial && !(v < confirming.v)) return toast('No pagamento parcial, o valor deve ser menor que o previsto.')
    void pay(confirming, date, v, partial).then((r) => r && setConfirming(null))
  }

  const step = (d: -1 | 1) => {
    const i = ymi(ym) + d
    setPeriod({ year: Math.floor(i / 12), month: i % 12 })
  }

  const lim = addDays(today, 30)
  const lists = useMemo(() => {
    const open = all.filter(isOpen).sort((a, b) => (a.ef < b.ef ? -1 : a.ef > b.ef ? 1 : 0))
    return { late: open.filter((o) => o.ef < today), next: open.filter((o) => o.ef >= today && o.ef <= lim) }
  }, [all, today, lim])

  const addItem = ({ n, t, v, day, ym: sm }: { n: string; t: 'P' | 'R'; v: number; day: number; ym: string }) => {
    const c = cats.find((x) => x.t === (t === 'R' ? 'R' : 'D'))?.n
    void write(() => apiFetch('/agenda/items', { method: 'POST', body: { n, t, v, day, fr: 'u', s: sm, ...(c ? { c } : {}) } }), 'Vencimento adicionado.')
  }

  return (
    <>
      <div className="row" style={{ marginBottom: 14, justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="seg" style={{ flexWrap: 'wrap' }}>
          {TABS.map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{n}</button>)}
        </div>
        <button className="b s" title="Exportar para Google Calendar ou Outlook" onClick={() => onDownload('/api/v1/agenda/calendar.ics', 'agenda-financeiro.ics')}>Exportar .ics</button>
      </div>

      {confirming && tab !== 'itens' && tab !== 'fer' && (
        <div className="card" style={{ borderColor: 'var(--ac)' }}>
          <h3>{confirming.t === 'R' ? 'Confirmar recebimento' : 'Confirmar pagamento'}: {confirming.n}</h3>
          <div className="row">
            <label>Data<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label>Valor (R$)<input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} /></label>
            <button className="b" onClick={() => confirm(false)}>{confirming.t === 'R' ? 'Recebido' : 'Pago'}</button>
            <button className="b s" onClick={() => confirm(true)}>Só uma parte</button>
            <button className="b s" onClick={() => setConfirming(null)}>Voltar</button>
          </div>
        </div>
      )}

      {tab === 'cal' && <Calendar year={year} month={month} occs={near} wk0={cfg.wk0} closeDay={closeDay} holiday={holiday} onStep={step} onAddItem={addItem} notify={toast} actions={actions} />}
      {tab === 'lista' && (
        <>
          <div className="card" data-testid="ag-late"><h3>Atrasados</h3><OccurrenceTable items={lists.late} {...actions} /></div>
          <div className="card" data-testid="ag-next"><h3>Próximos 30 dias</h3><OccurrenceTable items={lists.next} {...actions} /></div>
        </>
      )}
      {tab === 'fluxo' && <Flow year={year} month={month} occs={near} accDefault={cfg.accDef} onStep={step} />}
      {tab === 'itens' && <Items />}
      {tab === 'fer' && <Holidays initialYear={year} />}
      {all.length === 0 && tab === 'lista' && <p className="mut sm">Nenhum vencimento cadastrado. Cadastre itens em <button className="lk" onClick={() => setTab('itens')}>Itens e fatura</button> ou importe um backup com agenda em <Link className="lk" href="/dados">Dados</Link>.</p>}
    </>
  )
}
