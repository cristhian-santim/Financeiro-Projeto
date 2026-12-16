import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { json } from '@/server/http'
import { handle } from '@/server/route'
import { getLoan } from '@/server/repo/loan'

export const dynamic = 'force-dynamic'

export const GET = (req: Request) => handle(req, () => json(getLoan(getDb(), new URL(req.url).searchParams.get('ref') ?? today(), new URL(req.url).searchParams.get('credor') ?? undefined)))
