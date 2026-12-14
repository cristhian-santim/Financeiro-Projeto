import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { renameDevPerson } from '@/server/repo/devs'

export const dynamic = 'force-dynamic'

export const POST = (req: Request) =>
  handle(req, async ({ app }) => {
    const b = (await readJson(req)) as { from?: unknown; to?: unknown } | null
    return json(renameDevPerson(getDb(), app, b?.from, b?.to))
  })
