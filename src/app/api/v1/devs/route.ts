import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { createDev, listDevs, validateDev } from '@/server/repo/devs'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) => handle(req, () => json({ items: listDevs(getDb()) }))

export const POST = (req: Request) =>
  handle(req, async ({ app }) => {
    const d = createDev(getDb(), app, validateDev(await readJson(req), true))
    return json(d, { status: 201, rev: d.rev })
  })
