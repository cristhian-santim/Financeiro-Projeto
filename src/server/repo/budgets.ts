import { and, eq } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { budgets } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { withWrite } from './withWrite'

const bad = (m: string) => new HttpError(400, 'validation', m)
const YM = /^\d{4}-\d{2}$/
const now = () => Date.now()
const out = (r: any) => ({ ym: r.ym, category: r.category, v: r.v, rev: r.rev })
const key = (ym: string, category: string) => and(eq(budgets.ym, ym), eq(budgets.category, category))

export function listBudgets(db: Db, ym?: string) {
  if (ym !== undefined && !YM.test(ym)) throw bad('ym deve ser AAAA-MM.')
  const rows = ym ? db.select().from(budgets).where(eq(budgets.ym, ym)).all() : db.select().from(budgets).all()
  return rows.map(out)
}

/** Porta do `bg`. `If-Match`: rev da linha, ou 0 quando ainda não existe. */
export function setBudget(db: Db, app: string, ym: string, category: string, value: unknown, check: (rev: number) => void) {
  if (!YM.test(ym) || !category) throw bad('Informe o mês (AAAA-MM) e a categoria.')
  if (!Number.isInteger(value) || (value as number) < 0) throw bad('value deve ser inteiro de centavos, zero ou mais.')
  return withWrite(db, { app, action: 'orçamento', a: `${ym} ${category}` }, (tx) => {
    const cur = tx.select().from(budgets).where(key(ym, category)).get()
    check(cur?.rev ?? 0)
    if (cur) tx.update(budgets).set({ v: value as number, rev: cur.rev + 1, updatedAt: now() }).where(key(ym, category)).run()
    else tx.insert(budgets).values({ ym, category, v: value as number, rev: 1, createdAt: now(), updatedAt: now() }).run()
    return out(tx.select().from(budgets).where(key(ym, category)).get())
  })
}

export function deleteBudget(db: Db, app: string, ym: string, category: string, check: (rev: number) => void): void {
  withWrite(db, { app, action: 'remover orçamento', a: `${ym} ${category}` }, (tx) => {
    const cur = tx.select().from(budgets).where(key(ym, category)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Orçamento não encontrado.')
    check(cur.rev)
    tx.delete(budgets).where(key(ym, category)).run()
  })
}
