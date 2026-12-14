import { getDb } from '@/server/db'
import { ifMatch, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { publicKey, readPublicSetting, writePublicSetting } from '@/server/repo/settings'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ key: string }> }

export const GET = (req: Request, { params }: Ctx) =>
  handle(req, async () => {
    const s = readPublicSetting(getDb(), publicKey((await params).key))
    return json(s, { rev: s.rev })
  })

export const PUT = (req: Request, { params }: Ctx) =>
  handle(req, async ({ app }) => {
    const key = publicKey((await params).key)
    if (!req.headers.has('if-match')) ifMatch(req, 0)
    const body = (await readJson(req)) as { value?: unknown } | null
    const s = writePublicSetting(getDb(), app, key, body?.value, (rev) => ifMatch(req, rev))
    return json(s, { rev: s.rev })
  })
