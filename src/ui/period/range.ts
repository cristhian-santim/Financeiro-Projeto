/** Intervalo de datas (inclusive, ISO) do período: um mês (`month` 0–11) ou o ano todo (`month` = -1). */
export function periodRange(year: number, month: number): { from: string; to: string } {
  if (month < 0) return { from: `${year}-01-01`, to: `${year}-12-31` }
  const mm = String(month + 1).padStart(2, '0')
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-31` } // comparação de texto ISO: 31 serve para qualquer mês
}

export const inPeriod = (d: string, year: number, month: number): boolean => {
  const { from, to } = periodRange(year, month)
  return d >= from && d <= to
}
