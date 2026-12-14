import { getDb } from '@/server/db'
import { today } from '@/server/clock'
import { handle } from '@/server/route'
import { buildXlsx } from '@/server/export/xlsx'

export const dynamic = 'force-dynamic'

/** Planilha do Excel com as mesmas abas e colunas do `exp()` do app antigo. */
export const GET = (req: Request) =>
  handle(req, () =>
    new Response(new Uint8Array(buildXlsx(getDb(), today())), {
      headers: {
        'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'content-disposition': 'attachment; filename="Controle_Financeiro.xlsx"',
        'cache-control': 'no-store',
      },
    }),
  )
