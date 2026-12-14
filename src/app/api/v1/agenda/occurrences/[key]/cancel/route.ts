import { getDb } from '@/server/db'
import { requireAuth } from '@/server/auth'
import { errorResponse, json } from '@/server/http'
import { cancelOccurrence } from '@/server/repo/txOps'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  try {
    const { app } = requireAuth(req)
    cancelOccurrence(getDb(), app, decodeURIComponent((await params).key))
    return json({ ok: true })
  } catch (e) {
    return errorResponse(e)
  }
}
