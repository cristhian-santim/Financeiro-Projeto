import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { json } from '@/server/http'
import { handle } from '@/server/route'
import { materializeCards } from '@/server/repo/cards'

export const dynamic = 'force-dynamic'

/** Lança as cobranças que faltam de todos os cartões (o app antigo fazia isso a cada abertura). Idempotente. */
export const POST = (req: Request) => handle(req, ({ app }) => json(materializeCards(getDb(), app, today())))
