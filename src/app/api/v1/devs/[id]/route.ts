import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { deleteDev, updateDev, validateDev } from '@/server/repo/devs'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }

export const PATCH = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const id = (await params).id
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const d = updateDev(getDb(), app, id, validateDev(await readJson(req), false), (rev) => ifMatch(req, rev))
    return json(d, { rev: d.rev })
  })

export const DELETE = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const id = (await params).id
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    deleteDev(getDb(), app, id, (rev) => ifMatch(req, rev))
    return new Response(null, { status: 204 })
  })
