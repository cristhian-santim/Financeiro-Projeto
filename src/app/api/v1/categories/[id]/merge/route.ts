import { getDb } from '@/server/db'
import { HttpError, json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { mergeCategory } from '@/server/repo/categories'

export const dynamic = 'force-dynamic'

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(req, async ({ app }) => {
    const id = Number((await params).id)
    if (!Number.isInteger(id)) throw new HttpError(404, 'not_found', 'Categoria não encontrada.')
    const body = (await readJson(req)) as { into?: unknown } | null
    return json(mergeCategory(getDb(), app, id, body?.into))
  })
