import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { getParams, updateParams } from '@/server/repo/agenda'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) =>
  handle(req, () => {
    const p = getParams(getDb())
    return json(p, { rev: p.rev })
  })

export const PUT = (req: Request) =>
  handle(req, async ({ app }) => {
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const p = updateParams(getDb(), app, await readJson(req), (rev) => ifMatch(req, rev))
    return json(p, { rev: p.rev })
  })
