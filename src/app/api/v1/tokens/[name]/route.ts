import { getDb } from '@/server/db'
import { requireSession } from '@/server/auth'
import { handle } from '@/server/route'
import { revokeApiToken } from '@/server/repo/tokens'

export const dynamic = 'force-dynamic'

export const DELETE = (req: Request, { params }: { params: Promise<{ name: string }> }) =>
  handle(req, async (who) => {
    requireSession(who)
    const { app } = who
    revokeApiToken(getDb(), app, decodeURIComponent((await params).name))
    return new Response(null, { status: 204 })
  })
