import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { readAccounts, saveAccounts } from '@/server/repo/cards'

export const dynamic = 'force-dynamic'

/** Cartões de crédito (nome, fechamento e vencimento de cada um). O primeiro é o cartão principal. */
export const GET = (req: Request) =>
  handle(req, () => {
    const r = readAccounts(getDb())
    return json({ items: r.items, rev: r.rev }, { rev: r.rev })
  })

export const PUT = (req: Request) =>
  handle(req, async ({ app }) => {
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const body = (await readJson(req)) as { items?: unknown }
    const r = saveAccounts(getDb(), app, body?.items, (rev) => ifMatch(req, rev))
    return json({ items: r.items, rev: r.rev }, { rev: r.rev })
  })
