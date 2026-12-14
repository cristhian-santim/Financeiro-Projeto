import type { Cents } from './money'
import type { Tx } from './types'

/** Quanto do lançamento já foi pago/recebido. */
export const paidAmount = (t: Tx): Cents =>
  t.ps === 'pend' || t.ps === 'cancel' ? 0 : t.ps === 'part' ? t.pv || 0 : t.v

export type TxState = 'paid' | 'pend' | 'late' | 'part' | 'cancel'

/** Situação do lançamento hoje: pendente vencido vira `late`. */
export const txStatus = (t: Tx, today: string): TxState =>
  t.ps === 'pend' ? (t.d < today ? 'late' : 'pend') : t.ps === 'part' ? 'part' : t.ps === 'cancel' ? 'cancel' : 'paid'
