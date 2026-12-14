import { eq } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { devs } from '@/server/db/schema'
import { HttpError } from '@/server/http'
import { SPECS, fromRow, toRow } from '@/server/import/tables'
import { newId } from './ids'
import { withWrite } from './withWrite'

const bad = (m: string) => new HttpError(400, 'validation', m)
const KEYS = new Set(['w', 'd', 't', 'v', 's', 'ps'])
const DATE = /^\d{4}-\d{2}-\d{2}$/
const now = () => Date.now()
const out = (r: any) => ({ ...fromRow(r, SPECS.devs), rev: r.rev })

export function validateDev(b: unknown, full: boolean): Record<string, any> {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Corpo inválido.')
  const o = { ...(b as Record<string, any>) }
  for (const k of Object.keys(o)) if (!KEYS.has(k)) throw bad(`Campo desconhecido: ${k}.`)
  if (full || 'w' in o) {
    if (typeof o.w !== 'string' || !o.w.trim()) throw bad('Informe a pessoa.')
    o.w = o.w.trim()
  }
  if (full || 't' in o) if (o.t !== 'e' && o.t !== 'p') throw bad('t deve ser e (emprestei) ou p (recebi).')
  if (full) {
    if (!Number.isInteger(o.v) || o.v <= 0) throw bad('Informe um valor maior que zero, em centavos inteiros.')
  } else if ('v' in o && (!Number.isInteger(o.v) || o.v < 0)) throw bad('Valor inválido (centavos inteiros, zero ou mais).')
  if ('d' in o && o.d !== '' && !(typeof o.d === 'string' && DATE.test(o.d))) throw bad('d deve ser AAAA-MM-DD.')
  if ('s' in o && typeof o.s !== 'string') throw bad('s deve ser texto.')
  if ('ps' in o && o.ps !== null && !['paid', 'pend', 'part', 'cancel'].includes(o.ps)) throw bad('ps inválido.')
  return o
}

export const listDevs = (db: Db) => db.select().from(devs).all().map(out)

export function createDev(db: Db, app: string, input: Record<string, any>) {
  const id = newId()
  return withWrite(db, { app, action: 'criar registro de devedor', a: id }, (tx) => {
    tx.insert(devs).values({ ...toRow({ s: '', ...input }, SPECS.devs, now()), id } as any).run()
    return out(tx.select().from(devs).where(eq(devs.id, id)).get())
  })
}

export function updateDev(db: Db, app: string, id: string, patch: Record<string, any>, check: (rev: number) => void) {
  return withWrite(db, { app, action: 'alterar registro de devedor', a: id }, (tx) => {
    const cur = tx.select().from(devs).where(eq(devs.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Registro não encontrado.')
    check(cur.rev)
    tx.update(devs).set({ ...patch, rev: cur.rev + 1, updatedAt: now() } as any).where(eq(devs.id, id)).run()
    return out(tx.select().from(devs).where(eq(devs.id, id)).get())
  })
}

export function deleteDev(db: Db, app: string, id: string, check: (rev: number) => void): void {
  withWrite(db, { app, action: 'excluir registro de devedor', a: id }, (tx) => {
    const cur = tx.select().from(devs).where(eq(devs.id, id)).get()
    if (!cur) throw new HttpError(404, 'not_found', 'Registro não encontrado.')
    check(cur.rev)
    tx.delete(devs).where(eq(devs.id, id)).run()
  })
}

/** Porta do `devRen`. */
export function renameDevPerson(db: Db, app: string, from: unknown, to: unknown) {
  if (typeof from !== 'string' || !from || typeof to !== 'string' || !to.trim()) throw bad('Informe o nome atual e o novo.')
  return withWrite(db, { app, action: 'renomear pessoa (devedores)', a: from, b: to.trim() }, (tx) => ({
    updated: tx.update(devs).set({ w: to.trim() }).where(eq(devs.w, from)).run().changes,
  }))
}
