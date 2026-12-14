import { prepared, type Db } from '@/server/db'
import { SPECS, fromRow } from '@/server/import/tables'
import type { Tx } from '@/domain/types'

export type BatchOpts = {
  /** `false`: só os lançamentos visíveis; `true`: só os ocultos (histórico das planilhas); omitido: todos. */
  hidden?: boolean
  /** `true`: por data (e ordem de inserção); senão, na ordem de inserção. */
  byDate?: boolean
  size?: number
}

/**
 * Lê os lançamentos em lotes por chave (`rowid`, ou data + `rowid`): nenhum cursor fica aberto entre um lote e outro
 * (a conexão é única; com um cursor aberto, as outras requisições esperariam o download terminar).
 */
export function* txBatches(db: Db, o: BatchOpts = {}): Generator<Tx[]> {
  const size = o.size ?? 2000
  const flt = o.hidden === undefined ? '' : o.hidden ? ' and h = 1' : ' and (h is null or h = 0)'
  const sql = o.byDate
    ? `select rowid as _rid, * from transactions where (d > @d or (d = @d and rowid > @r))${flt} order by d, rowid limit @lim`
    : `select rowid as _rid, * from transactions where rowid > @r${flt} order by rowid limit @lim`
  const st = prepared(db, sql)
  let d = '', r = 0
  for (;;) {
    const rows = st.all(o.byDate ? { d, r, lim: size } : { r, lim: size }) as any[]
    if (!rows.length) return
    yield rows.map((x) => fromRow(x, SPECS.transactions) as unknown as Tx)
    const last = rows[rows.length - 1]
    d = last.d
    r = last._rid
    if (rows.length < size) return
  }
}
