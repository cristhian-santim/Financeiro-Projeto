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

// ---- API pública: só estas chaves (as demais guardam estado interno do empréstimo e da agenda)
import { DEFAULT_CFG } from '@/domain/config'
import { HttpError } from '@/server/http'
import { withWrite } from './withWrite'

export const PUBLIC_KEYS = ['cfg', 'meta', 'open', 'ref', 'ms'] as const
export type PublicKey = (typeof PUBLIC_KEYS)[number]

export function publicKey(k: string): PublicKey {
  if (!(PUBLIC_KEYS as readonly string[]).includes(k)) throw new HttpError(404, 'not_found', 'Configuração não encontrada.')
  return k as PublicKey
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export function readPublicSetting(db: Db, key: PublicKey) {
  const s = getSetting<Record<string, unknown>>(db, key)
  const value = key === 'cfg' ? { ...DEFAULT_CFG, ...(s?.value ?? {}) } : (s?.value ?? {})
  return { key, value, rev: s?.rev ?? 0 }
}

/** `If-Match`: rev da configuração (0 se ainda não existe). `cfg` é mesclado com os padrões, como o `DEFCFG` do app antigo. */
export function writePublicSetting(db: Db, app: string, key: PublicKey, value: unknown, check: (rev: number) => void) {
  if (!isObject(value)) throw new HttpError(400, 'validation', 'value deve ser um objeto.')
  if (key === 'open' && !Object.values(value).every((v) => Number.isInteger(v))) throw new HttpError(400, 'validation', 'open deve mapear ano para centavos inteiros.')
  const stored = key === 'cfg' ? { ...DEFAULT_CFG, ...value } : value
  return withWrite(db, { app, action: `alterar configuração ${key}` }, (tx) => {
    check(getSetting(tx, key)?.rev ?? 0)
    return { key, value: stored, rev: putSetting(tx, key, stored) }
  })
}
