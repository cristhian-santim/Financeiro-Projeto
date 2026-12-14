import { getDb } from '@/server/db'
import { requireAuth } from '@/server/auth'
import { errorResponse, json } from '@/server/http'
import { payOccurrence } from '@/server/repo/txOps'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  try {
    const { app } = requireAuth(req)
    const key = decodeURIComponent((await params).key)
    return json(payOccurrence(getDb(), app, key, await req.json().catch(() => null)))
  } catch (e) {
    return errorResponse(e)
  }
}
