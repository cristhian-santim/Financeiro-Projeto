import { eq, sql } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { agendaItems, budgets, cards, categories, receivables, transactions } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { PALETTE } from '@/domain/config'
import { withWrite, type WriteTx } from './withWrite'

const bad = (m: string) => new HttpError(400, 'validation', m)
const now = () => Date.now()
const out = (r: any) => ({ id: r.id, n: r.n, t: r.t, g: r.g, c: r.c, position: r.position, rev: r.rev })

export function listCategories(db: Db) {
  const rows = db.$client.prepare(`
    select c.*,
      (select count(*) from transactions t where t.c = c.n and t.t = c.t and (t.h is null or t.h = 0) and (t.ps is null or t.ps <> 'cancel')) as count,
      (select coalesce(sum(t.v), 0) from transactions t where t.c = c.n and t.t = c.t and (t.h is null or t.h = 0) and (t.ps is null or t.ps <> 'cancel')) as total
    from categories c order by c.position, c.id`).all() as any[]
  return rows.map((r) => ({ ...out(r), count: r.count, total: r.total }))
}

const dupOf = (tx: Db | WriteTx, n: string, t: string, exceptId?: number) =>
  (tx as Db).select().from(categories).where(sql`lower(${categories.n}) = ${n.toLowerCase()} and ${categories.t} = ${t}`).all().some((r) => r.id !== exceptId)

export function createCategory(db: Db, app: string, b: unknown) {
  const o = b as { n?: unknown; t?: unknown; c?: unknown } | null
  const n = typeof o?.n === 'string' ? o.n.trim() : ''
  if (!n) throw bad('Dê um nome à categoria.')
  if (o?.t !== 'R' && o?.t !== 'D') throw bad('Tipo deve ser R ou D.')
  if (o.c !== undefined && (typeof o.c !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(o.c))) throw bad('Cor inválida (#rrggbb).')
  return withWrite(db, { app, action: 'criar categoria', a: n }, (tx) => {
    if (dupOf(tx, n, o.t as string)) throw new HttpError(409, 'conflict', 'Essa categoria já existe.')
    const count = tx.select({ c: sql<number>`count(*)` }).from(categories).get()!.c
    const pos = (tx.select({ m: sql<number>`coalesce(max(position), -1)` }).from(categories).get()!.m) + 1
    const r = tx.insert(categories).values({ n, t: o.t as string, g: n, c: (o.c as string) ?? PALETTE[count % PALETTE.length], position: pos, rev: 1, createdAt: now(), updatedAt: now() }).returning().get()
    return out(r)
  })
}

/** Porta do `rn`/`cl`: renomear (com cascata em lançamentos do mesmo tipo e, para despesa, orçamento e cartões) e/ou trocar a cor. */
export function updateCategory(db: Db, app: string, id: number, patch: unknown, check: (rev: number) => void) {
  const b = patch as { n?: unknown; c?: unknown } | null
  if (!b || typeof b !== 'object') throw bad('Corpo inválido.')
  for (const k of Object.keys(b)) if (k !== 'n' && k !== 'c') throw bad(`Campo desconhecido: ${k}.`)
  if ('c' in b && (typeof b.c !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(b.c))) throw bad('Cor inválida (#rrggbb).')
  const n = 'n' in b ? (typeof b.n === 'string' ? b.n.trim() : '') : undefined
  if (n === '') throw bad('Dê um nome à categoria.')
  return withWrite(db, { app, action: 'alterar categoria', a: String(id) }, (tx) => {
    const cur = tx.select().from(categories).where(eq(categories.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Categoria não encontrada.')
    check(cur.rev)
    if (!(('c' in b && b.c !== cur.c) || (n !== undefined && n !== cur.n))) return out(cur) // nada mudou: não sobe a rev
    const set: Record<string, any> = { rev: cur.rev + 1, updatedAt: now() }
    if ('c' in b) set.c = b.c
    if (n !== undefined && n !== cur.n) {
      if (dupOf(tx, n, cur.t, id)) throw new HttpError(409, 'conflict', 'Já existe uma categoria com esse nome.')
      tx.update(transactions).set({ c: n, rev: sql`${transactions.rev} + 1`, updatedAt: now() }).where(sql`${transactions.c} = ${cur.n} and ${transactions.t} = ${cur.t}`).run()
      if (cur.t === 'D') {
        tx.run(sql`delete from budgets where category = ${n} and exists (select 1 from budgets b where b.category = ${cur.n})`)
        tx.update(budgets).set({ category: n }).where(eq(budgets.category, cur.n)).run()
        tx.update(cards).set({ c: n }).where(eq(cards.c, cur.n)).run()
      }
      set.n = n
    }
    tx.update(categories).set(set).where(eq(categories.id, id)).run()
    return out(tx.select().from(categories).where(eq(categories.id, id)).get())
  })
}

/** Porta do `catMerge`: move tudo para a categoria de destino (mesmo tipo) e remove a origem. */
export function mergeCategory(db: Db, app: string, id: number, into: unknown) {
  if (typeof into !== 'string' || !into) throw bad('Escolha a categoria de destino.')
  return withWrite(db, { app, action: 'mesclar categoria', a: String(id), b: into }, (tx) => {
    const src = tx.select().from(categories).where(eq(categories.id, id)).get()
    if (!src) throw new HttpError(404, 'not_found', 'Categoria não encontrada.')
    const dest = tx.select().from(categories).where(sql`${categories.n} = ${into} and ${categories.t} = ${src.t}`).get()
    if (!dest) {
      const other = tx.select().from(categories).where(eq(categories.n, into)).get()
      if (other) throw bad('O destino precisa ser do mesmo tipo.')
      throw new HttpError(404, 'not_found', 'Categoria de destino não encontrada.')
    }
    if (dest.id === src.id) throw bad('Origem e destino são a mesma categoria.')
    const moved = tx.update(transactions).set({ c: dest.n, rev: sql`${transactions.rev} + 1`, updatedAt: now() }).where(sql`${transactions.c} = ${src.n} and ${transactions.t} = ${src.t}`).run().changes
    if (src.t === 'D') {
      tx.update(cards).set({ c: dest.n }).where(eq(cards.c, src.n)).run()
      tx.update(receivables).set({ k: dest.n }).where(eq(receivables.k, src.n)).run()
      tx.run(sql`insert into budgets (ym, category, v, rev, created_at, updated_at)
        select ym, ${dest.n}, v, 1, ${now()}, ${now()} from budgets where category = ${src.n}
        on conflict (ym, category) do update set v = budgets.v + excluded.v, rev = budgets.rev + 1, updated_at = excluded.updated_at`)
      tx.delete(budgets).where(eq(budgets.category, src.n)).run()
    }
    tx.update(agendaItems).set({ c: dest.n }).where(sql`${agendaItems.c} = ${src.n} and ((${agendaItems.t} = 'R') = ${src.t === 'R' ? 1 : 0})`).run()
    tx.delete(categories).where(eq(categories.id, id)).run()
    return { moved, into: dest.n }
  })
}

/** Porta do `dc`: só exclui categoria sem lançamentos. */
export function deleteCategory(db: Db, app: string, id: number, check: (rev: number) => void): void {
  withWrite(db, { app, action: 'excluir categoria', a: String(id) }, (tx) => {
    const cur = tx.select().from(categories).where(eq(categories.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Categoria não encontrada.')
    check(cur.rev)
    const n = tx.select({ c: sql<number>`count(*)` }).from(transactions).where(sql`${transactions.c} = ${cur.n} and ${transactions.t} = ${cur.t}`).get()!.c
    if (n) throw new HttpError(409, 'conflict', `“${cur.n}” tem ${n} lançamentos. Mude a categoria deles antes de excluir.`)
    tx.delete(categories).where(eq(categories.id, id)).run()
  })
}
