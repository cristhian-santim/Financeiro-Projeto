import { getDb } from '@/server/db'
import { handle } from '@/server/route'
import { revokeApiToken } from '@/server/repo/tokens'

export const dynamic = 'force-dynamic'

export const DELETE = (req: Request, { params }: { params: Promise<{ name: string }> }) =>
  handle(req, async ({ app }) => {
    revokeApiToken(getDb(), app, decodeURIComponent((await params).name))
    return new Response(null, { status: 204 })
  })
