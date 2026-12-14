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

export type Who = { app: string; /** Como entrou: `bearer` (apps) ou `cookie` (a interface no navegador). */ via?: 'bearer' | 'cookie' }

function tokenFrom(req: Request): { token: string; via: 'bearer' | 'cookie' } | null {
  const auth = req.headers.get('authorization')
  const m = auth?.match(/^Bearer\s+(\S+)$/i)
  if (m) return { token: m[1], via: 'bearer' }
  const cookie = req.headers.get('cookie')
  const c = cookie?.split(';').map((s) => s.trim()).find((s) => s.startsWith(SESSION_COOKIE + '='))
  if (!c) return null
  try {
    return { token: decodeURIComponent(c.slice(SESSION_COOKIE.length + 1)), via: 'cookie' }
  } catch {
    return null // cookie malformado (ex.: %E0) é "sem sessão", não erro 500
  }
}

/** Quem está chamando: Bearer (apps) ou cookie de sessão da interface. Nulo se ausente, errado ou revogado. */
export function authenticate(req: Request, db: Db = getDb()): Who | null {
  const t = tokenFrom(req)
  const who = authenticateToken(t?.token, db)
  return who && t ? { ...who, via: t.via } : null
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Defesa contra CSRF para quem entra por cookie (o navegador o anexa sozinho, até em páginas de outra porta do mesmo IP,
 * que contam como "mesmo site"). Escrita vinda de outra origem é recusada; Bearer não precisa (o navegador não o anexa sozinho).
 */
export function assertSameOrigin(req: Request): void {
  if (SAFE.has(req.method.toUpperCase())) return
  const site = req.headers.get('sec-fetch-site')
  const origin = req.headers.get('origin')
  const host = req.headers.get('host') ?? new URL(req.url).host
  let foreign = site != null && site !== 'same-origin' && site !== 'none'
  if (origin) {
    try { foreign ||= new URL(origin).host !== host } catch { foreign = true }
  }
  if (foreign) throw new HttpError(403, 'forbidden', 'Origem não permitida para gravar com a sessão do navegador.')
}

/** Mesma checagem para um token já extraído (usada pelo login da interface). */
export function authenticateToken(token: string | null | undefined, db: Db = getDb()): { app: string } | null {
  if (!token) return null
  const row = db.select().from(apiTokens).where(and(eq(apiTokens.hash, hash(token)), isNull(apiTokens.revokedAt))).get()
  return row ? { app: row.name } : null
}

export function requireAuth(req: Request, db: Db = getDb()): Who {
  const a = authenticate(req, db)
  if (!a) throw new HttpError(401, 'unauthorized', 'Token ausente ou inválido.')
  if (a.via === 'cookie') assertSameOrigin(req)
  return a
}

/** Só a sessão da interface (cookie) passa: um token de app não administra tokens (um token vazado não pode criar outro). */
export function requireSession(who: Who): void {
  if (who.via !== 'cookie') throw new HttpError(403, 'forbidden', 'Criar e revogar tokens é feito pela interface (ou pela linha de comando), não por um token de app.')
}
