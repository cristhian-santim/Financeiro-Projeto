import vm from 'node:vm'

type Raw = Record<string, any>

const SCRIPT = /<script>\s*(const \$=s=>document[\s\S]*?)<\/script><\/body>/
const embedded = (html: string, id: string) => html.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`))?.[1]

/**
 * Tira os dados de dentro do `Meu-Financeiro.html` do app antigo: o estado inicial embutido (`#seed`) com as migrações
 * `mig2`..`mig7` aplicadas, o mesmo JSON que o botão "backup" do app gera (`JSON.stringify(S)`).
 *
 * O script do app roda num contexto isolado do `node:vm`, sem `process`, `require`, rede nem arquivos (a tela, o
 * IndexedDB e o Chart.js são substituídos por pegadinhas inertes) e com tempo limite. Quem envia o arquivo é a própria
 * pessoa (o mesmo código roda no navegador dela quando abre o HTML), e o vm não é uma fronteira de segurança contra um
 * HTML hostil: por isso só a sessão da interface pode chamar isto.
 */
export function extractLegacyState(html: string, opts: { timeoutMs?: number } = {}): Raw {
  const m = html.match(SCRIPT)
  const seed = embedded(html, 'seed')
  if (!m || !seed) throw new Error('Este arquivo HTML não parece ser o Meu Financeiro antigo (não achei o script e os dados embutidos).')
  const timeout = opts.timeoutMs ?? 20_000
  // tira a linha de inicialização (`load().then(...)`), que mexe na tela e no IndexedDB
  const code = m[1].replace(/^load\(\)\.then\(.*$/m, '')

  const stub: any = new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : stub),
    apply: () => stub,
    construct: () => stub,
    set: () => true,
  })
  const blocks: Record<string, { textContent: string }> = { '#seed': { textContent: seed } }
  const fp = embedded(html, 'fp')
  if (fp) blocks['#fp'] = { textContent: fp }
  const documentStub = new Proxy({}, { get: (_t, k) => (k === 'querySelector' ? (sel: string) => blocks[sel] ?? stub : stub) })

  const ctx = vm.createContext({
    document: documentStub, indexedDB: stub, XLSX: stub, Chart: stub, window: stub, navigator: stub,
    localStorage: stub, matchMedia: stub, Notification: stub, location: stub,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, scrollTo: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, requestAnimationFrame: () => 0, structuredClone, console: { log() {}, warn() {}, error() {} },
  })
  try {
    vm.runInContext(code, ctx, { timeout })
    // o que `load()` faz ao abrir pela primeira vez: estado = seed, padrões, e as migrações
    vm.runInContext(
      `S=JSON.parse($('#seed').textContent);
       S.cats=S.cats||defs();S.bud=S.bud||{};S.tx=S.tx||[];S.cards=S.cards||[];S.dev=S.dev||[];S.open=S.open||{};S.ms=S.ms||{};S.ref=S.ref||{};S.meta=S.meta||{};S.cfg={...DEFCFG,...(S.cfg||{})};
       mig2();mig3();mig4();mig5();mig6();mig7();`,
      ctx,
      { timeout },
    )
    return JSON.parse(vm.runInContext('JSON.stringify(S)', ctx, { timeout }))
  } catch (e) {
    const msg = (e as Error).message ?? String(e)
    if (/timed out/i.test(msg)) throw new Error('O HTML demorou demais para ser lido (tempo esgotado). Use o backup .json do app antigo.')
    throw new Error(`Não foi possível ler os dados desse HTML: ${msg}`)
  }
}
