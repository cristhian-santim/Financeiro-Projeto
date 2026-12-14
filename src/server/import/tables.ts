type Row = Record<string, any>

/** Como um objeto do app antigo vira linha de tabela: colunas conhecidas, booleanos e JSON; o resto vai para `extra`. */
export type Spec = { cols: string[]; bools?: string[]; json?: string[]; keepNull?: string[] }

export const SPECS = {
  categories: { cols: ['n', 't', 'g', 'c'] },
  transactions: { cols: ['id', 'd', 's', 't', 'c', 'v', 'pe', 'fp', 'it', 'hc', 'dv', 'nt', 'h', 'sd', 'rw', 'ag', 'p', 'ps', 'pv', 'pd'] },
  cards: { cols: ['id', 's', 'v', 'n', 'd', 'c', 'm', 'e', 'x', 'vh'], bools: ['m'], json: ['vh'] },
  devs: { cols: ['id', 'w', 'd', 't', 'v', 's', 'ps'] },
  agendaItems: { cols: ['id', 'n', 't', 'c', 'pe', 'v', 'day', 'rule', 'fr', 's', 'e', 'mo', 'np', 'kw', 'rw', 'off'], bools: ['off'], keepNull: ['day'] },
  occurrences: { cols: ['s', 'd', 'v', 'tx', 'cr', 'ids'], json: ['ids'] },
  loanAportes: { cols: ['id', 'd', 'v', 's'] },
  loanPayments: { cols: ['id', 'd', 'v', 's', 'ps'] },
  receivables: { cols: ['id', 'w', 's', 'v', 'c', 'k', 'm', 'd', 'e', 'n'], bools: ['m'] },
} satisfies Record<string, Spec>

export function toRow(obj: Row, spec: Spec, now: number): Row {
  const known = new Set(spec.cols)
  const row: Row = { rev: 1, createdAt: now, updatedAt: now }
  const rest: Row = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue
    if (!known.has(k)) rest[k] = v
    else if (spec.json?.includes(k)) row[k] = JSON.stringify(v)
    else if (spec.bools?.includes(k) && typeof v === 'boolean') row[k] = v ? 1 : 0
    else row[k] = v
  }
  row.extra = Object.keys(rest).length ? JSON.stringify(rest) : null
  return row
}

export function fromRow(row: Row, spec: Spec): Row {
  const out: Row = {}
  for (const k of spec.cols) {
    const v = row[k]
    if (v == null) {
      if (spec.keepNull?.includes(k)) out[k] = null
      continue
    }
    if (spec.json?.includes(k)) out[k] = JSON.parse(v)
    else if (spec.bools?.includes(k)) out[k] = v === 1 || v === true
    else out[k] = v
  }
  if (row.extra) Object.assign(out, JSON.parse(row.extra))
  return out
}
