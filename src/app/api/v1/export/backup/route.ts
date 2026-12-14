import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { handle } from '@/server/route'
import { exportLegacy } from '@/server/import/exportLegacy'

export const dynamic = 'force-dynamic'

/** O banco inteiro no formato do backup JSON do app antigo (valores em reais), para baixar. */
export const GET = (req: Request) =>
  handle(req, () =>
    new Response(JSON.stringify(exportLegacy(getDb())), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="backup-financeiro-${today()}.json"`,
        'cache-control': 'no-store',
      },
    }),
  )
