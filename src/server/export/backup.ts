import { toLegacyState, txToLegacy } from '@/domain/legacy'
import type { Db } from '@/server/db'
import { readState } from '@/server/import/readState'
import { txBatches } from './txBatches'

/**
 * O backup JSON no formato do app antigo (o mesmo de `exportLegacy`), em pedaços: o estado sem lançamentos de uma vez
 * e os lançamentos em lotes, para que o pico de memória não dependa do número de lançamentos.
 */
export function* backupChunks(db: Db): Generator<string> {
  const legacy = toLegacyState(readState(db, { tx: false }))
  let first = true
  yield '{'
  for (const key of Object.keys(legacy)) {
    yield (first ? '' : ',') + JSON.stringify(key) + ':'
    first = false
    if (key !== 'tx') {
      yield JSON.stringify(legacy[key])
      continue
    }
    yield '['
    let sep = ''
    for (const batch of txBatches(db)) {
      yield sep + batch.map((t) => JSON.stringify(txToLegacy(t))).join(',')
      sep = ','
    }
    yield ']'
  }
  yield '}'
}
