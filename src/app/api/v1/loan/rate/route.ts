import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { setRate } from '@/server/repo/loan'

export const dynamic = 'force-dynamic'

export const PUT = (req: Request) =>
  handle(req, async ({ app }) => {
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const body = (await readJson(req)) as { rate?: unknown } | null
    const r = setRate(getDb(), app, body?.rate, (rev) => ifMatch(req, rev))
    return json(r, { rev: r.rev })
  })
