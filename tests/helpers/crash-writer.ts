// Processo filho do teste de queda: grava lotes de 3 lançamentos (cada lote numa transação) até ser morto.
import { getDb } from '../../src/server/db'
import { withWrite } from '../../src/server/repo/withWrite'
import { SPECS, toRow } from '../../src/server/import/tables'
import { transactions } from '../../src/server/db/schema'

const db = getDb()
const base = Date.now()
let i = 0
for (;;) {
  const n = i++
  withWrite(db, { app: 'crash', action: 'lote', a: String(n) }, (tx) => {
    for (let k = 0; k < 3; k++) {
      const row = toRow({ d: '2026-12-01', s: `lote ${n}`, t: 'D', c: 'Teste', v: 100 + k }, SPECS.transactions, Date.now())
      tx.insert(transactions).values({ ...row, id: `${base}-${n}-${k}` } as any).run()
    }
  })
  process.stdout.write(`ok ${n}\n`)
  await new Promise((r) => setImmediate(r))
}
