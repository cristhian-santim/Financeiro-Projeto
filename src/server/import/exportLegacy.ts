import { toLegacyState } from '@/domain/legacy'
import type { Db } from '@/server/db'
import { readState } from './readState'

/** O banco no formato do backup JSON do app antigo (reais). */
export const exportLegacy = (db: Db) => toLegacyState(readState(db))
