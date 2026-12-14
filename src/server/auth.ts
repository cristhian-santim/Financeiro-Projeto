import { createHash, randomBytes } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { getDb, type Db } from './db'
import { apiTokens } from './db/schema'
import { HttpError } from './http'

export const SESSION_COOKIE = 'fin_session'

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
const hash = hashToken

/** Valor novo de token (mostrado uma única vez a quem o criou). */
export const newTokenValue = () => 'fin_' + randomBytes(24).toString('base64url')

/** Cria um token para o app `name`. O valor só aparece aqui; o banco guarda o hash. */
export function createToken(db: Db, name: string): string {
  const token = newTokenValue()
  db.insert(apiTokens).values({ name, hash: hash(token), createdAt: Date.now() }).run()
  return token
}

export function revokeToken(db: Db, name: string): void {
  const r = db.update(apiTokens).set({ revokedAt: Date.now() }).where(and(eq(apiTokens.name, name), isNull(apiTokens.revokedAt))).run()
  if (r.changes === 0) throw new Error(`token "${name}" não encontrado`)
}

function tokenFrom(req: Request): string | null {
  const auth = req.headers.get('authorization')
  const m = auth?.match(/^Bearer\s+(\S+)$/i)
  if (m) return m[1]
  const cookie = req.headers.get('cookie')
  const c = cookie?.split(';').map((s) => s.trim()).find((s) => s.startsWith(SESSION_COOKIE + '='))
  return c ? decodeURIComponent(c.slice(SESSION_COOKIE.length + 1)) : null
}

/** Quem está chamando: Bearer (apps) ou cookie de sessão da interface. Nulo se ausente, errado ou revogado. */
export function authenticate(req: Request, db: Db = getDb()): { app: string } | null {
  return authenticateToken(tokenFrom(req), db)
}

/** Mesma checagem para um token já extraído (usada pelo login da interface). */
export function authenticateToken(token: string | null | undefined, db: Db = getDb()): { app: string } | null {
  if (!token) return null
  const row = db.select().from(apiTokens).where(and(eq(apiTokens.hash, hash(token)), isNull(apiTokens.revokedAt))).get()
  return row ? { app: row.name } : null
}

export function requireAuth(req: Request, db: Db = getDb()): { app: string } {
  const a = authenticate(req, db)
  if (!a) throw new HttpError(401, 'unauthorized', 'Token ausente ou inválido.')
  return a
}
