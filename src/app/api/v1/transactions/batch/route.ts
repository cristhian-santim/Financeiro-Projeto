import { getDb } from '@/server/db'
import { requireAuth } from '@/server/auth'
import { errorResponse, json } from '@/server/http'
import { batchTransactions } from '@/server/repo/txOps'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const { app } = requireAuth(req)
    return json(batchTransactions(getDb(), app, await req.json().catch(() => null)))
  } catch (e) {
    return errorResponse(e)
  }
}
