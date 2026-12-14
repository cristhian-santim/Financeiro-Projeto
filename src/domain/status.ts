import type { Cents } from './money'
import type { Tx } from './types'

/** Quanto do lançamento já foi pago/recebido. */
export const paidAmount = (t: Tx): Cents =>
  t.ps === 'pend' || t.ps === 'cancel' ? 0 : t.ps === 'part' ? t.pv || 0 : t.v
