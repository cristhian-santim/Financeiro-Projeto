import { weekday } from '@/domain/dates'

export const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** 2026-03-09 → "09/03/2026"; vazio → "—". */
export const fdt = (s?: string | null): string => (s ? `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—')
/** 2026-03-09 → "seg 09/03". */
export const fwd = (s: string): string => `${WD[weekday(s)]} ${s.slice(8)}/${s.slice(5, 7)}`
export const monthYear = (ym: string): string => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`

const utc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))
/** Dias entre duas datas ISO (b − a). */
export const daysBetween = (a: string, b: string): number => Math.round((utc(b) - utc(a)) / 864e5)

/** Centavos → texto para o campo de valor: 150000 → "1500,00". */
export const centsToInput = (c: number): string => (c / 100).toFixed(2).replace('.', ',')

export const localToday = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
