/** Datas como texto ISO (AAAA-MM-DD), sem depender do fuso da máquina. */

export type Holiday = { d: string; n: string; f: number }
export type HolidayConfig = { off: Record<string, boolean>; extra: { d: string; n: string }[] }
export type Rule = 'keep' | 'prev' | 'next'

const p2 = (n: number) => String(n).padStart(2, '0')
const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))
const fromUtc = (ms: number) => {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`
}

export const addDays = (iso: string, n: number): string => fromUtc(toUtc(iso) + n * 864e5)

/** 0 = domingo … 6 = sábado. */
export const weekday = (iso: string): number => new Date(toUtc(iso)).getUTCDay()

export const daysInMonth = (y: number, m1: number): number => new Date(Date.UTC(y, m1, 0)).getUTCDate()

/** Páscoa pelo algoritmo do app antigo. */
export function easter(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1
  return `${y}-${p2(mo)}-${p2(da)}`
}

const cache = new Map<number, Holiday[]>()

/** Feriados nacionais, de SP e de Taubaté, na mesma ordem do app antigo. */
export function holidays(y: number): Holiday[] {
  const hit = cache.get(y)
  if (hit) return hit
  const e = easter(y)
  const list: Holiday[] = [
    { d: `${y}-01-01`, n: 'Confraternização Universal', f: 0 },
    { d: addDays(e, -48), n: 'Carnaval (segunda)', f: 1 },
    { d: addDays(e, -47), n: 'Carnaval (terça)', f: 1 },
    { d: addDays(e, -2), n: 'Sexta-feira Santa', f: 0 },
    { d: `${y}-04-21`, n: 'Tiradentes', f: 0 },
    { d: `${y}-05-01`, n: 'Dia do Trabalho', f: 0 },
    { d: addDays(e, 60), n: 'Corpus Christi', f: 1 },
    { d: `${y}-09-07`, n: 'Independência do Brasil', f: 0 },
    { d: `${y}-10-12`, n: 'Nossa Senhora Aparecida', f: 0 },
    { d: `${y}-11-02`, n: 'Finados', f: 0 },
    { d: `${y}-11-15`, n: 'Proclamação da República', f: 0 },
    { d: `${y}-11-20`, n: 'Consciência Negra', f: 0 },
    { d: `${y}-12-25`, n: 'Natal', f: 0 },
    { d: `${y}-07-09`, n: 'Revolução Constitucionalista (feriado estadual SP)', f: 0 },
    { d: `${y}-12-05`, n: 'Aniversário de Taubaté (feriado municipal)', f: 0 },
  ]
  cache.set(y, list)
  return list
}

export const holidayOf = (iso: string, cfg: HolidayConfig) =>
  holidays(+iso.slice(0, 4)).find((h) => h.d === iso && !cfg.off[iso]) ?? cfg.extra.find((h) => h.d === iso)

export const isBusinessDay = (iso: string, cfg: HolidayConfig): boolean => {
  const w = weekday(iso)
  return w > 0 && w < 6 && !holidayOf(iso, cfg)
}

/** Data efetiva: `keep` mantém; `prev`/`next` andam até o dia útil mais próximo. */
export function effectiveDate(iso: string, rule: Rule, cfg: HolidayConfig): string {
  if (rule === 'keep') return iso
  const step = rule === 'prev' ? -1 : 1
  let d = iso
  while (!isBusinessDay(d, cfg)) d = addDays(d, step)
  return d
}

/** Dia nominal no mês; se o dia não existe, usa o último dia do mês. */
export const nominalDate = (ym: string, day: number): string => {
  const y = +ym.slice(0, 4), m = +ym.slice(5, 7)
  return `${y}-${p2(m)}-${p2(Math.min(day, daysInMonth(y, m)))}`
}

/** Meses completos entre `from` e `ref` (nunca negativo). */
export function monthsDiff(from: string, ref: string): number {
  let n = (+ref.slice(0, 4) - +from.slice(0, 4)) * 12 + +ref.slice(5, 7) - +from.slice(5, 7)
  if (+ref.slice(8, 10) < +from.slice(8, 10)) n--
  return Math.max(0, n)
}

/** Índice absoluto de mês (ano*12 + mês-1) e o inverso. */
export const ymi = (ym: string): number => +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1
export const ymf = (i: number): string => `${Math.floor(i / 12)}-${p2((i % 12) + 1)}`
