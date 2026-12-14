import { eq, sql } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { settings } from '@/server/db/schema'
import type { WriteTx } from './withWrite'

export function getSetting<T = unknown>(db: Db | WriteTx, key: string): { value: T; rev: number } | null {
  const r = (db as Db).select().from(settings).where(eq(settings.key, key)).get()
  return r ? { value: JSON.parse(r.value) as T, rev: r.rev } : null
}

/** Grava (ou cria) a configuração e devolve a nova revisão. */
export function putSetting(tx: WriteTx, key: string, value: unknown): number {
  const now = Date.now()
  const v = JSON.stringify(value)
  tx.insert(settings).values({ key, value: v, rev: 1, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: settings.key, set: { value: v, rev: sql`${settings.rev} + 1`, updatedAt: now } }).run()
  return getSetting(tx, key)!.rev
}
