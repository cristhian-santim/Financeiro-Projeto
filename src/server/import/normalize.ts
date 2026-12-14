type Raw = Record<string, any>

const isObj = (x: unknown): x is Raw => !!x && typeof x === 'object' && !Array.isArray(x)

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
  const seen = new Set<string>()
  s.tx.forEach((t: Raw, i: number) => {
    const who = `lançamento ${t.id ?? i + 1}`
    bool(t)
    for (const k of ['v', 'pv']) {
      if (t[k] == null || t[k] === '') { if (k === 'v') throw new Error(`${who}: valor inválido (falta o valor).`); delete t[k]; continue }
      const n = typeof t[k] === 'string' ? Number(t[k]) : t[k]
      if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`${who}: valor inválido (${JSON.stringify(t[k])}). Use um número em reais, como 10.5.`)
      t[k] = n
    }
    if (t.id != null) {
      if (seen.has(String(t.id))) throw new Error(`lançamento ${t.id}: id repetido no backup.`)
      seen.add(String(t.id))
    }
  })

  objects(s.cats, 'categoria', () => 'esperado { n, t, … }')
  let duplicatedCategories = 0
  const cats = new Set<string>()
  s.cats = s.cats.filter((c: Raw) => {
    bool(c)
    const key = `${c.t}\u0000${c.n}`
    if (cats.has(key)) { duplicatedCategories++; return false }
    cats.add(key)
    return true
  })

  for (const k of ['cards', 'dev', 'rb'] as const) if (s[k]) { objects(s[k], k === 'cards' ? 'cartão' : k === 'dev' ? 'devolução' : 'a receber', () => 'esperado um objeto'); s[k].forEach(bool) }
  if (s.log) s.log = s.log.filter(isObj).map((e: Raw) => ({ ...e, n: e.n ?? '' }))

  if (s.loan != null) {
    if (!isObj(s.loan)) delete s.loan
    else {
      s.loan.aportes = Array.isArray(s.loan.aportes) ? s.loan.aportes : []
      s.loan.pag = Array.isArray(s.loan.pag) ? s.loan.pag : []
    }
  }
  if (s.ag != null) {
    if (!isObj(s.ag)) delete s.ag
    else {
      s.ag.items = Array.isArray(s.ag.items) ? s.ag.items : []
      s.ag.items.forEach((i: Raw) => isObj(i) && bool(i))
      s.ag.st = isObj(s.ag.st) ? s.ag.st : {}
      s.ag.v = isObj(s.ag.v) ? s.ag.v : {}
      s.ag.par = isObj(s.ag.par) ? s.ag.par : {}
      const hol = isObj(s.ag.hol) ? s.ag.hol : {}
      s.ag.hol = { off: isObj(hol.off) ? hol.off : {}, extra: Array.isArray(hol.extra) ? hol.extra : [] }
    }
  }
  return { state: s, ignored: { duplicatedCategories } }
}
