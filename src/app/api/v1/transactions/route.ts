import { getDb } from '@/server/db'
import { requireAuth } from '@/server/auth'
import { today } from '@/server/clock'
import { errorResponse, HttpError, json } from '@/server/http'
import { createTransaction, listTransactions, validateTx } from '@/server/repo/transactions'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    requireAuth(req)
    const u = new URL(req.url).searchParams
    const limit = u.has('limit') ? Number(u.get('limit')) : 50
    if (!Number.isInteger(limit) || limit < 1) throw new HttpError(400, 'validation', 'limit deve ser um inteiro maior que zero.')
    const r = listTransactions(getDb(), {
      from: u.get('from') ?? undefined, to: u.get('to') ?? undefined, type: u.get('type') ?? undefined,
      category: u.get('category') ?? undefined, status: u.get('status') ?? undefined, person: u.get('person') ?? undefined,
      q: u.get('q') ?? undefined, hidden: u.get('hidden') === '1', cursor: u.get('cursor') ?? undefined,
      limit: Math.min(limit, 500), today: today(),
    })
    return json(r)
  } catch (e) {
    return errorResponse(e)
  }
}

export async function POST(req: Request) {
  try {
    const { app } = requireAuth(req)
    const body = validateTx(await req.json().catch(() => null), true)
    const t = createTransaction(getDb(), app, body)
    return json(t, { status: 201, rev: t.rev, headers: { location: `/api/v1/transactions/${t.id}` } })
  } catch (e) {
    return errorResponse(e)
  }
}
