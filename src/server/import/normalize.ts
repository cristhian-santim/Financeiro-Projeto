import { PALETTE } from '@/domain/config'

type Raw = Record<string, any>

const isObj = (x: unknown): x is Raw => !!x && typeof x === 'object' && !Array.isArray(x)

type ListSpec = {
  /** Como o registro é chamado nas mensagens (ex.: "cartão"). */
  label: string
  /** Prefixo do id gerado quando o registro não tem (o app antigo sempre grava; backups editados à mão podem não ter). */
  idPrefix?: string
  /** Campos sem os quais o registro não vale (campo → nome em português). */
  required: Record<string, string>
  /** Campos em reais que precisam ser número (texto numérico vira número). */
  money?: string[]
  /** Valores que o app antigo assume quando o campo falta. */
  defaults?: Record<string, unknown>
}

const present = (v: unknown) => v != null && v !== ''

/** Aplica o `ListSpec` a cada registro: padrões, id, números e obrigatórios, com erro que diz qual registro e qual campo. */
function fixList(list: Raw[], spec: ListSpec, nameOf?: (o: Raw) => string | undefined): void {
  list.forEach((o, i) => {
    for (const [k, v] of Object.entries(spec.defaults ?? {})) if (!present(o[k])) o[k] = typeof v === 'function' ? (v as (o: Raw, i: number) => unknown)(o, i) : v
    if (spec.idPrefix && !present(o.id)) o.id = `${spec.idPrefix}-${i + 1}`
    const name = nameOf?.(o)
    const who = `${spec.label} ${name ? `"${name}"` : (o.id ?? `#${i + 1}`)}`
    for (const [k, human] of Object.entries(spec.required)) {
      if (!present(o[k])) throw new Error(`${who}: falta ${human} (campo "${k}").`)
    }
    for (const k of spec.money ?? []) {
      if (!present(o[k])) continue
      const n = typeof o[k] === 'string' ? Number(o[k]) : o[k]
      if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`${who}: valor inválido (${JSON.stringify(o[k])}). Use um número em reais, como 10.5.`)
      o[k] = n
    }
  })
}

const PREFIX = 'imp'

/**
 * Deixa o JSON do backup no formato que o importador espera: ausentes e nulos viram os padrões (como o `rs()` do app
 * antigo tolerava), booleanos viram 1/0, texto numérico vira número, categorias repetidas ficam só a primeira.
 * O que não tem conserto vira um erro em português que diz qual registro é o problema.
 * Não altera a entrada; devolve a cópia limpa e o que foi ignorado.
 */
export function normalizeBackup(input: Raw): { state: Raw; ignored: { duplicatedCategories: number } } {
  const s: Raw = JSON.parse(JSON.stringify(input))

  for (const k of ['bud', 'open', 'ms', 'ref', 'meta', 'cfg']) if (!isObj(s[k])) delete s[k]
  for (const k of ['cards', 'dev', 'rb', 'log']) if (!Array.isArray(s[k])) delete s[k]

  const bool = (o: Raw) => { for (const k of Object.keys(o)) if (typeof o[k] === 'boolean') o[k] = o[k] ? 1 : 0 }
  const objects = (list: unknown[], what: string, label: (o: Raw, i: number) => string) =>
    list.forEach((o, i) => { if (!isObj(o)) throw new Error(`${what} ${i + 1}: não é um objeto (${label({}, i)}).`) })

  objects(s.tx, 'lançamento', () => 'esperado { d, s, t, c, v, … }')
  s.tx.forEach(bool)
  fixList(s.tx, { label: 'lançamento', idPrefix: `${PREFIX}-tx`, required: { d: 'a data', t: 'o tipo', c: 'a categoria', v: 'o valor' }, money: ['v', 'pv'], defaults: { s: '' } })
  const seen = new Set<string>()
  for (const t of s.tx as Raw[]) {
    if (seen.has(String(t.id))) throw new Error(`lançamento ${t.id}: id repetido no backup.`)
    seen.add(String(t.id))
  }

  objects(s.cats, 'categoria', () => 'esperado { n, t, … }')
  s.cats.forEach(bool)
  // a tela "Categorias" do app antigo grava `{n,t,c}`, sem `g`; sem cor, vale uma da paleta
  fixList(s.cats, { label: 'categoria', required: { n: 'o nome', t: 'o tipo (D ou R)' }, defaults: { g: (o: Raw) => o.n, c: (_o: Raw, i: number) => PALETTE[i % PALETTE.length] } }, (o) => o.n)
  let duplicatedCategories = 0
  const cats = new Set<string>()
  s.cats = s.cats.filter((c: Raw) => {
    const key = `${c.t}\u0000${c.n}`
    if (cats.has(key)) { duplicatedCategories++; return false }
    cats.add(key)
    return true
  })

  const lists: [string, ListSpec][] = [
    ['cards', { label: 'cartão', idPrefix: `${PREFIX}-card`, required: { s: 'a descrição', v: 'o valor', d: 'a data', c: 'a categoria' }, money: ['v'], defaults: { n: 0 } }],
    ['dev', { label: 'devolução', idPrefix: `${PREFIX}-dev`, required: { w: 'a pessoa', t: 'o tipo', v: 'o valor' }, money: ['v'] }],
    ['rb', { label: 'a receber', idPrefix: `${PREFIX}-rb`, required: { w: 'a pessoa', v: 'o valor' }, money: ['v'] }],
  ]
  for (const [k, spec] of lists) {
    if (!s[k]) continue
    objects(s[k], spec.label, () => 'esperado um objeto')
    s[k].forEach(bool)
    fixList(s[k], spec)
    for (const c of s[k] as Raw[]) if (k === 'cards' && Array.isArray(c.vh)) c.vh.forEach((x: Raw) => isObj(x) && 'v' in x && fixList([x], { label: 'histórico do cartão', required: {}, money: ['v'] }))
  }
  if (s.log) s.log = s.log.filter(isObj).map((e: Raw) => ({ ...e, n: e.n ?? '' }))

  if (s.loan != null) {
    if (!isObj(s.loan)) delete s.loan
    else {
      s.loan.aportes = Array.isArray(s.loan.aportes) ? s.loan.aportes : []
      s.loan.pag = Array.isArray(s.loan.pag) ? s.loan.pag : []
      if (!present(s.loan.rate)) s.loan.rate = 0.5 // padrão do `mig2` do app antigo
      fixList(s.loan.aportes, { label: 'aporte do empréstimo', idPrefix: `${PREFIX}-ap`, required: { d: 'a data', v: 'o valor' }, money: ['v'] })
      fixList(s.loan.pag, { label: 'pagamento do empréstimo', idPrefix: `${PREFIX}-pg`, required: { d: 'a data', v: 'o valor' }, money: ['v'] })
    }
  }
  if (s.ag != null) {
    if (!isObj(s.ag)) delete s.ag
    else {
      s.ag.items = Array.isArray(s.ag.items) ? s.ag.items : []
      s.ag.items = s.ag.items.filter(isObj)
      s.ag.items.forEach(bool)
      fixList(s.ag.items, { label: 'item da agenda', idPrefix: `${PREFIX}-ag`, required: { n: 'o nome', t: 'o tipo (P ou R)', c: 'a categoria', v: 'o valor', rule: 'a regra de dia útil', fr: 'a periodicidade' }, money: ['v'] }, (o) => o.n)
      if (!present(s.ag.start)) s.ag.start = s.ag.items.map((i: Raw) => i.s).filter(present).sort()[0] ?? new Date().toISOString().slice(0, 7)
      s.ag.st = isObj(s.ag.st) ? s.ag.st : {}
      s.ag.v = isObj(s.ag.v) ? s.ag.v : {}
      s.ag.par = { close: 15, due: 20, ...(isObj(s.ag.par) ? s.ag.par : {}) } // padrão do `mig3` do app antigo
      const hol = isObj(s.ag.hol) ? s.ag.hol : {}
      s.ag.hol = { off: isObj(hol.off) ? hol.off : {}, extra: Array.isArray(hol.extra) ? hol.extra : [] }
    }
  }
  return { state: s, ignored: { duplicatedCategories } }
}
