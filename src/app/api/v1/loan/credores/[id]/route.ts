import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { deleteLender, updateLender } from '@/server/repo/loan'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }

export const PATCH = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    return json(updateLender(getDb(), app, (await params).id, await readJson(req), (rev) => ifMatch(req, rev)))
  })

export const DELETE = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    deleteLender(getDb(), app, (await params).id, (rev) => ifMatch(req, rev))
    return new Response(null, { status: 204 })
  })
