import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { createCategory, listCategories } from '@/server/repo/categories'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) => handle(req, () => json({ items: listCategories(getDb()) }))

export const POST = (req: Request) =>
  handle(req, async ({ app }) => {
    const c = createCategory(getDb(), app, await readJson(req))
    return json(c, { status: 201, rev: c.rev })
  })
