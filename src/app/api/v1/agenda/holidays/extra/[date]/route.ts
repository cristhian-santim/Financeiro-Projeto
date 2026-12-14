import { getDb } from '@/server/db'
import { ifMatch } from '@/server/http'
import { handle } from '@/server/route'
import { deleteExtraHoliday } from '@/server/repo/agenda'

export const dynamic = 'force-dynamic'

export const DELETE = (req: Request, { params }: { params: Promise<{ date: string }> }) =>
  handle(req, async ({ app }) => {
    const d = (await params).date
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    deleteExtraHoliday(getDb(), app, d, (rev) => ifMatch(req, rev))
    return new Response(null, { status: 204 })
  })
