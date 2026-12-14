import { getDb } from '@/server/db'
import { json } from '@/server/http'
import { handle } from '@/server/route'
import { listBudgets } from '@/server/repo/budgets'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) => handle(req, () => json({ items: listBudgets(getDb(), new URL(req.url).searchParams.get('ym') ?? undefined) }))
