import type { Db } from '@/server/db'
import { log } from '@/server/db/schema'

export type WriteTx = Parameters<Parameters<Db['transaction']>[0]>[0]
export type WriteCtx = { app: string; action: string; a?: string; b?: string; x?: string }

/** Roda `fn` numa transação e grava a entrada de log (com o app de origem) na mesma transação. Se `fn` lançar, nada persiste. */
export function withWrite<T>(db: Db, ctx: WriteCtx, fn: (tx: WriteTx) => T): T {
  return db.transaction((tx) => {
    const result = fn(tx)
    tx.insert(log).values({ t: Date.now(), n: ctx.action, a: ctx.a ?? null, b: ctx.b ?? null, x: ctx.x ?? null, app: ctx.app }).run()
    return result
  })
}
