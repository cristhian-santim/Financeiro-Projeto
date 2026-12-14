import { getDb } from '@/server/db'
import { requireAuth } from '@/server/auth'
import { errorResponse, HttpError, ifMatch, json } from '@/server/http'
import { deleteTransaction, getTransaction, updateTransaction, validateTx } from '@/server/repo/transactions'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: Request, { params }: Ctx) {
  try {
    requireAuth(req)
    const t = getTransaction(getDb(), (await params).id)
    if (!t) throw new HttpError(404, 'not_found', 'Lançamento não encontrado.')
    return json(t, { rev: t.rev })
  } catch (e) {
    return errorResponse(e)
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { app } = requireAuth(req)
    const id = (await params).id
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const patch = validateTx(await req.json().catch(() => null), false)
    const t = updateTransaction(getDb(), app, id, patch, (rev) => ifMatch(req, rev))
    return json(t, { rev: t.rev })
  } catch (e) {
    return errorResponse(e)
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  try {
    const { app } = requireAuth(req)
    const id = (await params).id
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    deleteTransaction(getDb(), app, id, (rev) => ifMatch(req, rev))
    return new Response(null, { status: 204 })
  } catch (e) {
    return errorResponse(e)
  }
}
