import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { createLender, listLenders } from '@/server/repo/loan'

export const dynamic = 'force-dynamic'

/** Credores (pessoas a quem devo) com saldo de cada um e o total. */
export const GET = (req: Request) =>
  handle(req, () => {
    const r = listLenders(getDb(), new URL(req.url).searchParams.get('ref') ?? today())
    return json(r, { rev: r.rev })
  })

export const POST = (req: Request) =>
  handle(req, async ({ app }) => {
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const l = createLender(getDb(), app, await readJson(req), (rev) => ifMatch(req, rev))
    return json(l, { status: 201 })
  })
