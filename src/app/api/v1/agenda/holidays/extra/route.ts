import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { addExtraHoliday } from '@/server/repo/agenda'

export const dynamic = 'force-dynamic'

export const POST = (req: Request) =>
  handle(req, async ({ app }) => {
    const h = addExtraHoliday(getDb(), app, await readJson(req))
    return json(h, { status: 201, rev: h.rev })
  })
