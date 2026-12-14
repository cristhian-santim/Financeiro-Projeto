import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { json } from '@/server/http'
import { handle, readJson } from '@/server/route'
import { createCard, listCards } from '@/server/repo/cards'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) => handle(req, () => json({ items: listCards(getDb()) }))

export const POST = (req: Request) =>
  handle(req, async ({ app }) => {
    const r = createCard(getDb(), app, await readJson(req), today())
    return json(r, { status: 201, rev: r.card.rev })
  })
