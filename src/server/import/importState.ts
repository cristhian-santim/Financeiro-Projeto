import { fromLegacyState } from '@/domain/legacy'
import type { Db } from '@/server/db'
import * as t from '@/server/db/schema'
import { normalizeBackup } from './normalize'
import { SPECS, toRow } from './tables'

export type ImportReport = Record<string, number>

const CHUNK = 100

/**
 * Importa o estado do app antigo (JSON do backup) para o banco: valida como o `rs()` do app antigo,
 * converte reais em centavos e substitui tudo numa transação. Pode ser repetido (apaga e reimporta).
 * Tokens de API não são tocados.
 */
export function importState(db: Db, input: unknown): ImportReport {
  const j = input as Record<string, unknown> | null
  if (!j || typeof j !== 'object' || !Array.isArray(j.tx) || !Array.isArray(j.cats)) throw new Error('arquivo inválido')
  const { state: clean, ignored } = normalizeBackup(j)
  const s = fromLegacyState(clean)
  const now = Date.now()
  const report: ImportReport = {}
  if (ignored.duplicatedCategories) report.categoriasDuplicadasIgnoradas = ignored.duplicatedCategories

  db.transaction((d) => {
    const put = (name: string, table: any, rows: Record<string, any>[]) => {
      for (let i = 0; i < rows.length; i += CHUNK) d.insert(table).values(rows.slice(i, i + CHUNK)).run()
      report[name] = rows.length
    }
    for (const table of [t.categories, t.transactions, t.budgets, t.cards, t.devs, t.agendaItems, t.agendaOccurrences, t.agendaHolidays,
      t.loanAportes, t.loanPayments, t.receivables, t.settings, t.log]) d.delete(table).run()

    put('categories', t.categories, s.cats.map((c, i) => ({ ...toRow(c, SPECS.categories, now), position: i })))
    put('transactions', t.transactions, s.tx.map((x) => toRow(x, SPECS.transactions, now)))
    put('budgets', t.budgets, Object.entries(s.bud).flatMap(([ym, m]) =>
      Object.entries(m).map(([category, v]) => ({ ym, category, v, rev: 1, createdAt: now, updatedAt: now }))))
    put('cards', t.cards, s.cards.map((x) => toRow(x, SPECS.cards, now)))
    put('devs', t.devs, s.dev.map((x) => toRow(x, SPECS.devs, now)))
    put('receivables', t.receivables, s.rb.map((x) => toRow(x, SPECS.receivables, now)))

    const settings: Record<string, unknown> = { cfg: s.cfg, meta: s.meta, open: s.open, ref: s.ref, ms: s.ms }
    if (s.loan) {
      settings['loan.rate'] = s.loan.rate
      put('loan_aportes', t.loanAportes, s.loan.aportes.map((x) => toRow(x, SPECS.loanAportes, now)))
      put('loan_payments', t.loanPayments, s.loan.pag.map((x) => toRow(x, SPECS.loanPayments, now)))
    }
    if (s.ag) {
      settings['ag.start'] = s.ag.start
      settings['ag.par'] = s.ag.par
      put('agenda_items', t.agendaItems, s.ag.items.map((x, i) => ({ ...toRow(x, SPECS.agendaItems, now), position: i })))
      const keys = new Set([...Object.keys(s.ag.st), ...Object.keys(s.ag.v)])
      put('agenda_occurrences', t.agendaOccurrences, [...keys].map((key) => ({
        ...toRow(s.ag!.st[key] ?? {}, SPECS.occurrences, now),
        key,
        valueOverride: s.ag!.v[key] ?? null,
      })))
      put('agenda_holidays', t.agendaHolidays, [
        ...Object.keys(s.ag.hol.off).map((day) => ({ d: day, kind: 'off', n: null, rev: 1, createdAt: now, updatedAt: now })),
        ...s.ag.hol.extra.map((h) => ({ d: h.d, kind: 'extra', n: h.n, rev: 1, createdAt: now, updatedAt: now })),
      ])
    }
    put('settings', t.settings, Object.entries(settings).map(([key, value]) => ({ key, value: JSON.stringify(value), rev: 1, createdAt: now, updatedAt: now })))
    put('log', t.log, (s.log as any[]).map((e) => ({ t: e.t, n: e.n, a: e.a ?? null, b: e.b ?? null, x: e.x ?? null, app: null })))
    d.insert(t.log).values({ t: now, n: 'importação', a: `${s.tx.length} lançamentos`, b: null, x: null, app: 'import' }).run()
  })
  return report
}

/**
 * Migrações do app antigo (`mig2`..`mig7`) que o backup ainda não passou. O app antigo as aplica ao abrir e grava `meta.vN`;
 * um backup exportado antes delas importa sem erro, mas os números só batem com o app depois de abri-lo e exportar de novo.
 */
export function legacyMigrationsMissing(state: Record<string, any>): string[] {
  const meta: Record<string, unknown> = state.meta ?? {}
  return ['v2', 'v3', 'v4', 'v5', 'v6', 'v7'].filter((k) => !meta[k])
}
