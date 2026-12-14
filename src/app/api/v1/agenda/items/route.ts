import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { createItem, listItems, validateItem } from '@/server/repo/agenda'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) => handle(req, () => json({ items: listItems(getDb()) }))

export const POST = (req: Request) =>
  handle(req, async ({ app }) => {
    const it = createItem(getDb(), app, validateItem((await readJson(req)) ?? {}))
    return json(it, { status: 201, rev: it.rev })
  })
