import { and, eq, isNull } from 'drizzle-orm'
import type { Db } from '@/server/db'
import { apiTokens } from '@/server/db/schema'
import { hashToken, newTokenValue } from '@/server/auth'
import { HttpError } from '@/server/http'
import { withWrite } from './withWrite'

export type TokenInfo = { name: string; createdAt: number; revokedAt: number | null }

/** Lista os tokens (nome, criação, revogação). Nunca devolve o valor nem o hash. */
export function listTokens(db: Db): TokenInfo[] {
  return db.select().from(apiTokens).orderBy(apiTokens.id).all().map((r) => ({ name: r.name, createdAt: r.createdAt, revokedAt: r.revokedAt }))
}

/** Cria um token para o app `name`. O valor volta só aqui; o log registra o nome, nunca o valor. */
export function createApiToken(db: Db, app: string, name: unknown): { name: string; token: string } {
  if (typeof name !== 'string' || !name.trim()) throw new HttpError(400, 'validation', 'Informe o nome do app.')
  const n = name.trim()
  if (n.length > 60) throw new HttpError(400, 'validation', 'O nome deve ter até 60 caracteres.')
  return withWrite(db, { app, action: 'criar token', a: n }, (tx) => {
    if (tx.select().from(apiTokens).where(eq(apiTokens.name, n)).get()) {
      throw new HttpError(409, 'conflict', 'Já existe um token com esse nome (os revogados também contam). Escolha outro nome.')
    }
    const token = newTokenValue()
    tx.insert(apiTokens).values({ name: n, hash: hashToken(token), createdAt: Date.now() }).run()
    return { name: n, token }
  })
}

/** Revoga o token `name`; a próxima chamada com ele recebe 401. */
export function revokeApiToken(db: Db, app: string, name: string): void {
  withWrite(db, { app, action: 'revogar token', a: name }, (tx) => {
    const r = tx.update(apiTokens).set({ revokedAt: Date.now() }).where(and(eq(apiTokens.name, name), isNull(apiTokens.revokedAt))).run()
    if (r.changes === 0) throw new HttpError(404, 'not_found', 'Token não encontrado (ou já revogado).')
  })
}
