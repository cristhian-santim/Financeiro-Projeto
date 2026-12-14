import { errorResponse } from '@/server/http'
import { SESSION_COOKIE, assertSameOrigin, authenticateToken } from '@/server/auth'

export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'no-store' }

/** Troca um token de app válido por cookie httpOnly (a interface usa a mesma autenticação da API, sem usuário/senha). */
export async function POST(req: Request): Promise<Response> {
  try { assertSameOrigin(req) } catch (e) { return errorResponse(e) }
  let body: { token?: unknown }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: { code: 'validation', message: 'Corpo inválido.' } }, { status: 400, headers: noStore })
  }
  const token = typeof body?.token === 'string' ? body.token.trim() : ''
  const who = authenticateToken(token)
  if (!who) return Response.json({ error: { code: 'unauthorized', message: 'Token inválido ou revogado.' } }, { status: 401, headers: noStore })
  // HTTP simples na LAN: sem Secure. O valor do cookie é o próprio token; revogar o token derruba a sessão na hora.
  const cookie = `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365}`
  return Response.json({ app: who.app }, { headers: { ...noStore, 'Set-Cookie': cookie } })
}

/** Sair: apaga o cookie. */
export async function DELETE(): Promise<Response> {
  return new Response(null, { status: 204, headers: { ...noStore, 'Set-Cookie': `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` } })
}
