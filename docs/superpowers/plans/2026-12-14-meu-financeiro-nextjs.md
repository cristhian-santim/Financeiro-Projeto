# Meu Financeiro: Next.js + SQLite + API na LAN — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o app de arquivo único `~/Downloads/Meu-Financeiro.html` por um app Next.js com SQLite e API REST autenticada na LAN, com os mesmos números e regras, e depois otimizá-lo.

**Architecture:** Regras de negócio num módulo puro `src/domain/` (sem banco, sem DOM, `today` sempre por parâmetro, dinheiro em centavos inteiros). Camada `src/server/` com Drizzle + better-sqlite3 (uma conexão, WAL), repositórios que gravam auditoria e `rev` na mesma transação, e route handlers REST em `src/app/api/v1/`. A interface (`src/app/(ui)/`) lê e grava só pela API via TanStack Query. O app antigo é a referência: um harness gera saídas "golden" a partir dele e os testes do domínio as reproduzem.

**Tech Stack:** Next.js (App Router) + TypeScript, Drizzle ORM + better-sqlite3, TanStack Query, Vitest + Testing Library, Chart.js, SheetJS (só exportar), npm.

**Spec:** `docs/superpowers/specs/2026-12-14-meu-financeiro-nextjs-design.md`

## Global Constraints

- Next.js (App Router) + TypeScript; SQLite em arquivo único, modo WAL; Drizzle ORM com better-sqlite3; TanStack Query na interface; Vitest; Chart.js mantido.
- Dinheiro como **inteiro em centavos** no banco e na API (`Math.round(v * 100)` na importação).
- Paridade: o app atual é a referência, comparação exata em centavos; **diferença de 1 centavo conta como falha a investigar**.
- Token: `Authorization: Bearer`, um por app, guardado com hash, nome e revogação. HTTP simples na LAN. Servidor em `0.0.0.0`, porta fixa **3100** (escolha minha).
- `If-Match` obrigatório em PUT, PATCH e DELETE (sem ele, **428**); conflito de `rev` devolve **409**. Criação não exige.
- Toda escrita (inclusive de outros apps) grava entrada no `log` na mesma transação, com o nome do app de origem.
- Operações compostas rodam numa transação.
- Backup diário com `VACUUM INTO`, mantendo as últimas **14** cópias (escolha minha), fora do git.
- **Dados reais nunca no git.** Pasta de dados: `FINANCEIRO_DATA_DIR`, padrão `~/Documents/meu-financeiro-dados/`; `.gitignore` cobre `*.db*`, `data/`, backups.
- Regras de negócio não mudam na portagem. Textos da interface em português (BR).
- O app atual já exporta o estado em JSON (aba Dados → backup) e o SheetJS só exporta (Excel e `.ics`); não criar importação de planilha.

## Review Focus

1. Valor ambíguo em ponto flutuante (ex.: 285 dividido em 250 + 35, 0,1 + 0,2): o round-trip importação → banco → exportação tem que dar centavos exatos.
2. Datas de borda na agenda: dia 31 em mês curto (`nomDate` usa o último dia), 29/fev, Páscoa e feriados móveis, dia de vencimento em fim de semana ou feriado (`eff`).
3. Dois clientes no mesmo registro: segundo `PATCH` com `rev` antigo recebe 409; sem `If-Match`, 428; token revogado recebe 401 na hora.
4. Backup JSON incompleto ou com lixo (sem `rb`, `tx` sem `pe`, categorias duplicadas): o importador tolera os ausentes como o app antigo e rejeita com mensagem clara o que não for um estado (`tx` e `cats` precisam ser listas).
5. Excluir lançamento ligado à agenda (`t.ag`) limpa o status da ocorrência; falha no meio de uma operação composta não deixa meia escrita.
6. Banco vazio (primeira execução) e lista com mais de 300 lançamentos: a interface mostra estado vazio sem quebrar e não trunca em 300 como o app antigo.

---

# Etapa 1: migrar

### Task 1: Esqueleto do projeto

**Files:** Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `.gitignore`, `.env.example`, `README.md`, `src/app/layout.tsx`, `src/app/page.tsx`. Modify: nenhum.

**Interfaces:** Produces: scripts `dev`, `build`, `start` (`next start -H 0.0.0.0 -p 3100`), `test`, `lint`.

- [ ] **Step 1:** `git init` em `~/Documents/meu-financeiro`, criar o projeto Next.js (App Router, TypeScript, sem Tailwind) e instalar `drizzle-orm`, `better-sqlite3`, `@tanstack/react-query`, `chart.js`, `xlsx`, e de desenvolvimento `vitest`, `@testing-library/react`, `jsdom`, `drizzle-kit`.
- [ ] **Step 2:** Escrever `.gitignore` (inclui `data/`, `*.db`, `*.db-wal`, `*.db-shm`, `backups/`, `.env*` exceto `.env.example`) e `.env.example` com `FINANCEIRO_DATA_DIR`.
- [ ] **Step 3:** Teste `tests/smoke.test.ts` com `expect(1+1).toBe(2)`; rodar `npm test` e ver passar.
- [ ] **Step 4:** Rodar `npm run build` e ver passar.
- [ ] **Step 5:** Commit do esqueleto junto com `docs/` (spec e este plano): `git add -A && git commit -m "esqueleto do projeto e documentos de desenho"`.

### Task 2: Harness "golden" do app antigo

**Files:** Create: `tools/legacy-golden/generate.mjs`, `tests/fixtures/synthetic-backup.json` (dados inventados, ~40 lançamentos cobrindo agenda, empréstimo, a receber, cartão), `tests/fixtures/synthetic-golden.json`, `tools/legacy-golden/README.md`. Test: `tests/golden-harness.test.ts`.

**Interfaces:** Produces: `node tools/legacy-golden/generate.mjs <legacy.html> <backup.json> <out.json>`; o `golden.json` tem a forma
`{ today: string; holidays: Record<year, [date,name][]>; totals: Record<"YYYY"|"YYYY-MM", {D:number,R:number}>; byCategory: Record<"YYYY"|"YYYY-MM", Record<"D|cat"|"R|cat", number>>; occurrences: Record<"YYYY-MM", {key,v,ef,status}[]>; loan: Record<date, {balance:number,...}>; receivables: Record<"YYYY-MM", number>; payStat: Record<"YYYY-MM", {dp,dg,rp,rg,late,rlate}> }` com valores já em centavos.

- [ ] **Step 1:** Teste `golden harness reproduz o fixture sintético`: gerar o golden a partir do HTML antigo + `synthetic-backup.json` e comparar com `synthetic-golden.json` (`toEqual`). Rodar e ver falhar (script não existe).
- [ ] **Step 2:** Implementar `generate.mjs`: carrega o script do app antigo num contexto isolado (jsdom ou `vm`, com stubs de `document`, `indexedDB`, `XLSX`, `Chart`), **fixa `Date` em 2026-12-14**, injeta `S` do backup, roda `mig2`–`mig7`, chama `byc`, `mon`, `sm`, `occM`, `loanAt`, `rbPrev`/`rbRec`, `payStat`, `hols` e serializa em centavos (`Math.round(x*100)`). Anotar no README que o HTML antigo nunca é modificado.
- [ ] **Step 3:** Gerar o fixture golden, conferir à mão três números contra a tela do app antigo aberto com o mesmo backup, e rodar o teste até passar.
- [ ] **Step 4:** Commit.

### Task 3: Domínio — dinheiro, datas e feriados

**Files:** Create: `src/domain/money.ts`, `src/domain/dates.ts`, `src/domain/types.ts`. Test: `tests/domain/dates.test.ts`, `tests/domain/money.test.ts`.

**Interfaces:** Produces:
`toCents(reais: number): number` (`Math.round(x*100)`), `fromCents(c: number): number`, `formatBRL(c: number): string` (igual a `f()` do app antigo, `pt-BR`/BRL).
`easter(y: number): Date`, `holidays(y: number): [string,string][]`, `isBusinessDay(iso: string, hol: HolidayConfig): boolean`, `effectiveDate(iso: string, rule: 'keep'|'prev'|'next', hol: HolidayConfig): string`, `nominalDate(ym: string, day: number): string`, `addDays(iso: string, n: number): string`, `monthsDiff(from: string, ref: string): number` (porta `easter`, `hols`, `isBiz`, `eff`, `nomDate`, `addD`, `mDiff`).
`types.ts`: `Cents = number`; `Tx`, `Category`, `Card`, `AgendaItem`, `Loan`, `Receivable` espelhando os campos do `S` antigo (`id,d,s,t:'R'|'D',c,v,pe,fp,h,ps,pv,rw,ag,nt,sd,it,dv,hc…`), com valores em `Cents`.

- [ ] **Step 1:** Testes: `holidays(y)` igual a `golden.holidays` para 2024–2030; `nominalDate('2026-02', 31)` retorna `'2026-02-28'`; `nominalDate('2028-02', 31)` retorna `'2028-02-29'`; `effectiveDate` em sábado com `'next'` cai na segunda e com `'prev'` na sexta; `toCents(0.1+0.2) === 30`; `toCents(285)` é 28500.
- [ ] **Step 2:** Rodar e ver falhar. Implementar portando a lógica do app antigo (`easter` e `hols` na linha do `HC`, `eff`, `nomDate`, `mDiff`), sem estado global (o cache `HC` vira memo local).
- [ ] **Step 3:** Rodar `npm test -- domain` e ver passar. Commit.

### Task 4: Domínio — agenda (ocorrências)

**Files:** Create: `src/domain/agenda.ts`. Test: `tests/domain/agenda.test.ts`.

**Interfaces:** Consumes: Task 3. Produces:
`occurrencesOf(ym: string, ag: AgendaState): Occurrence[]` (porta `occM`), `occurrenceStatus(o: Occurrence, today: string): 'paid'|'pend'|'late'|'part'|'cancel'` (porta `ostat`), `matchTransaction(o: Occurrence, txs: Tx[]): Tx | null` (porta `matchTx`), `occurrencesRange(from: string, to: string, ag: AgendaState): Occurrence[]`.
`Occurrence = { key: string; v: Cents; ef: string; it: AgendaItem; status?: … }`; `AgendaState` espelha `S.ag` (`start`, `items`, `st`, `v`, `par`, `hol`) em centavos.

- [ ] **Step 1:** Testes: para cada mês do fixture, `occurrencesOf(ym, ag)` tem as mesmas `key`, `v` e `ef` que `golden.occurrences[ym]`; item com vencimento 31 em mês curto cai no último dia; ocorrência cancelada continua cancelada; ocorrência com `ef < today` e sem status é `late`.
- [ ] **Step 2:** Ver falhar; portar `occM`, `ostat`, `matchTx`, `occRange` sem globais (`today` por parâmetro).
- [ ] **Step 3:** Passar; commit.

### Task 5: Domínio — empréstimo e a receber

**Files:** Create: `src/domain/loan.ts`, `src/domain/receivables.ts`. Test: `tests/domain/loan.test.ts`, `tests/domain/receivables.test.ts`.

**Interfaces:** Consumes: Task 3, Task 4. Produces:
`loanAt(loan: Loan, ref: string): LoanPosition` (porta `loanAt`; `LoanPosition` inclui `balance: Cents`), `receivableActive(r: Receivable, i: number, cards: Card[]): boolean` (porta `rbAct`), `receivablePlanned(w: string, i: number, rb: Receivable[], cards: Card[]): Cents` (porta `rbPrev`), `receivableReceived(w: string, y: number, m: number, txs: Tx[]): Cents` (porta `rbRec`).

- [ ] **Step 1:** Testes: `loanAt(loan, d).balance` igual a `golden.loan[d].balance` para as datas do golden; juros de taxa 0,5% em aportes com datas distintas dão o mesmo centavo; `receivablePlanned` igual a `golden.receivables[ym]` e valor recebido fora do mês não entra.
- [ ] **Step 2:** Falhar, portar, passar. Commit.

### Task 6: Domínio — agregados e status

**Files:** Create: `src/domain/aggregates.ts`, `src/domain/status.ts`. Test: `tests/domain/aggregates.test.ts`.

**Interfaces:** Consumes: Tasks 3–5. Produces:
`sumBy(a: Tx[], type?: 'R'|'D'): Cents` (`sm`), `monthlyTotals(a: Tx[], type?: 'R'|'D'): Cents[]` (`mon`, 12 posições), `byCategory(a: Tx[], type: 'R'|'D'): [string, Cents][]` (`byc`), `netAdjust(a: Tx[], rb: Receivable[]): Tx[]` (`adj`), `txStatus(t: Tx, today: string): 'paid'|'pend'|'late'|'part'|'cancel'` (`txS`), `paidAmount(t: Tx): Cents` (`paidAmt`), `payStats(ym: string, ctx: …): PayStat` (`payStat`), `balances(a: Tx[], opening: Cents): {atual: Cents; previsto: Cents}` (`saldos`).

- [ ] **Step 1:** Testes: `byCategory` e `monthlyTotals` iguais a `golden.byCategory` e `golden.totals` em todos os períodos; `payStats` igual ao golden; `paidAmount` de `ps:'part'` é `pv`, de `cancel`/`pend` é 0; `netAdjust` troca o recebível por despesa negativa na categoria `rbK`.
- [ ] **Step 2:** Falhar, portar (`sm`, `mon`, `byc`, `adj`, `txS`, `paidAmt`, `payStat`, `saldos`), passar.
- [ ] **Step 3:** Rodar o golden gerado do **backup real** (fora do git) e conferir que passa; se não passar, a diferença é o primeiro bug a investigar. Commit.

### Task 7: Esquema do banco e conexão

**Files:** Create: `src/server/db/schema.ts`, `src/server/db/index.ts`, `drizzle.config.ts`, `drizzle/` (migrações geradas). Test: `tests/server/db.test.ts`.

**Interfaces:** Produces: `getDb(): Db` (singleton via `globalThis`, abre `FINANCEIRO_DATA_DIR/financeiro.db`, `PRAGMA journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout`), `createTestDb(): Db` (em memória, com migrações). Tabelas (colunas espelham os campos do `S`, `id` texto, `rev` inteiro, `created_at`/`updated_at`): `categories`, `transactions`, `budgets` (mês × categoria), `cards`, `devs`, `agenda_items`, `agenda_occurrences` (chave, status, valor sobrescrito), `agenda_holidays` (data, `off`|`extra`, nome), `loan_aportes`, `loan_payments`, `receivables`, `settings` (chave → JSON: `cfg`, `meta`, `open`, `ref`, `ms`, parâmetros da agenda e taxa do empréstimo), `log`, `api_tokens`. Valores monetários em `integer`. Esquema exato de colunas é decisão de quem implementa, lendo o uso de `dev`, `ref` e `ms` no app antigo.

- [ ] **Step 1:** Teste: `createTestDb()` cria todas as tabelas; `getDb()` chamado duas vezes devolve a mesma instância; `PRAGMA journal_mode` retorna `wal`; índices existem em `transactions(date)`, `transactions(category)`, `transactions(status)`.
- [ ] **Step 2:** Falhar, escrever `schema.ts`, gerar a migração com `drizzle-kit`, implementar `index.ts`; passar. Commit.

### Task 8: Importador e exportador no formato antigo

**Files:** Create: `src/server/import/importState.ts`, `src/server/import/exportLegacy.ts`, `scripts/import.ts`. Test: `tests/server/import.test.ts`.

**Interfaces:** Consumes: Task 7, `toCents`. Produces: `importState(db: Db, state: unknown): ImportReport` (valida como o `rs()` do app antigo: `tx` e `cats` listas; completa ausentes com `{open:{},ms:{},ref:{},meta:{},bud:{},cards:[],dev:[],rb:[]}`; converte reais em centavos; **apaga e reimporta tudo numa transação**; idempotente), `exportLegacy(db: Db): LegacyState` (reais com duas casas), CLI `npm run import -- <backup.json>`.

- [ ] **Step 1:** Testes: importar `synthetic-backup.json` e exportar de volta é `toEqual` ao original normalizado (centavos → reais); importar duas vezes dá o mesmo banco; `{tx: [], cats: 'x'}` lança erro com a mensagem "arquivo inválido"; backup sem `rb` importa com `receivables` vazio; valor `285` (e `250`+`35`) mantém centavos exatos.
- [ ] **Step 2:** Falhar, implementar, passar.
- [ ] **Step 3:** Rodar a CLI com o backup **real** num banco temporário, comparar contagens com o app antigo (lançamentos, cartões, categorias). Commit.

### Task 9: Infraestrutura de escrita: auth, auditoria e `rev`

**Files:** Create: `src/server/auth.ts`, `src/server/repo/withWrite.ts`, `src/server/http.ts`, `scripts/token.ts`. Test: `tests/server/auth.test.ts`, `tests/server/withWrite.test.ts`.

**Interfaces:** Produces:
`authenticate(req: Request): {app: string} | null` (aceita `Authorization: Bearer fin_…` conferido por sha256 em `api_tokens` não revogado, ou cookie de sessão da interface, ver Task 16), `createToken(db, name): string` (mostra o valor uma vez), `revokeToken(db, name): void`.
`withWrite<T>(db, ctx: {app: string; action: string}, fn: (tx) => T): T` (transação; grava `log` com origem; se `fn` lançar, nada persiste).
`ifMatch(req: Request, current: number): void` (lança `HttpError(428)` sem o cabeçalho, `HttpError(409)` se `"<rev>"` ≠ atual), `json(data, init?)`, `HttpError`, formato de erro `{error:{code,message}}`, `ETag: "<rev>"` nas respostas.
CLI: `npm run token:create -- <app>`, `npm run token:revoke -- <app>`.

- [ ] **Step 1:** Testes: sem cabeçalho → `authenticate` nulo; token válido → `{app}`; token revogado → nulo imediatamente; `withWrite` com `fn` que lança depois de inserir deixa o banco intacto e sem linha de `log`; `ifMatch` sem cabeçalho → 428, rev errada → 409, certa → ok.
- [ ] **Step 2:** Falhar, implementar, passar. Commit.

### Task 10: API de lançamentos

**Files:** Create: `src/server/repo/transactions.ts`, `src/app/api/v1/transactions/route.ts`, `src/app/api/v1/transactions/[id]/route.ts`. Test: `tests/api/transactions.test.ts`.

**Interfaces:** Consumes: Tasks 7, 9. Produces: `GET /api/v1/transactions?from&to&type&category&status&person&q&limit&cursor` (mesmos filtros de `txFilter`, ordenado por data desc, paginado), `POST` (valida como `addTx`: data e categoria obrigatórias, valor > 0), `GET/PATCH/DELETE /api/v1/transactions/:id` (PATCH e DELETE exigem `If-Match`). Valores em centavos. Cada resposta traz `rev`.

- [ ] **Step 1:** Testes chamando os handlers com `new Request`: 401 sem token; `POST` cria e devolve `rev: 1`; `PATCH` sem `If-Match` → 428; `PATCH` com rev antigo → 409 e linha inalterada; dois `PATCH` seguidos com a rev nova, o segundo 409; `GET` com `q=mercado` filtra por descrição, categoria, pessoa e nota; `GET` com `limit=2` devolve cursor; valor 0 → 400; cada escrita cria linha em `log` com `app`.
- [ ] **Step 2:** Falhar, implementar, passar. Commit.

### Task 11: Operações compostas de lançamentos

**Files:** Create: `src/server/repo/txOps.ts`, `src/app/api/v1/transactions/batch/route.ts`. Test: `tests/api/txOps.test.ts`.

**Interfaces:** Consumes: Tasks 4, 6, 10. Produces: `POST /api/v1/transactions/batch` com `{ids: string[], action: 'status'|'category'|'person'|'delete', value}` (portas de `batch`/`setPs`, `bulkCat`, `bulkPe`, `delMany`), `POST /api/v1/agenda/occurrences/:key/pay` `{date, value, partial?}`, `…/undo`, `…/cancel` (portas de `agPay`, `agUndo`, `agCancel`). Todas numa transação e com `If-Match` por registro afetado quando aplicável.

- [ ] **Step 1:** Testes: batch de status em 3 lançamentos e um id inexistente na lista: nada muda e retorna 404 (transação inteira); excluir lançamento com `ag` apaga o status da ocorrência (`agenda_occurrences`); `bulkCat` só altera lançamentos do mesmo tipo da categoria e devolve a contagem; pagar ocorrência cria o lançamento ligado e marca a ocorrência; pagamento parcial grava `pv`; `undo` remove o lançamento criado.
- [ ] **Step 2:** Falhar, implementar (reusando `matchTransaction` e `txStatus` do domínio), passar. Commit.

### Task 12: API da agenda

**Files:** Create: `src/server/repo/agenda.ts`, rotas `src/app/api/v1/agenda/items/…`, `agenda/holidays/…`, `agenda/params/route.ts`, `agenda/occurrences/route.ts`. Test: `tests/api/agenda.test.ts`.

**Interfaces:** Produces: CRUD de `agenda_items` (portas de `agAdd`, `agSet`, `agDel`), `PUT /agenda/params` (`agPar`, limites 1–31), feriados extras e desligados (`holAdd`, `holDel`, `holTog`), `GET /agenda/occurrences?from&to` calculado pelo domínio (`occurrencesRange`), `PUT /agenda/occurrences/:key/value` (`agV`, arredonda a centavos), `GET /agenda/calendar.ics` (porta `agIcs`).

- [ ] **Step 1:** Testes: `GET occurrences` de um intervalo é igual a `golden.occurrences`; `PUT params` com `due: 45` vira 31 e com `0` vira 1; sobrescrever o valor de uma ocorrência persiste e aparece no `GET`; `.ics` contém só ocorrências `pend` e `late`.
- [ ] **Step 2:** Falhar, implementar, passar. Commit.

### Task 13: API de empréstimo e a receber

**Files:** Create: `src/server/repo/loan.ts`, `src/server/repo/receivables.ts`, rotas `src/app/api/v1/loan/…`, `receivables/…`. Test: `tests/api/loan.test.ts`, `tests/api/receivables.test.ts`.

**Interfaces:** Produces: `GET /loan?ref=YYYY-MM-DD` (posição por `loanAt`), CRUD de aportes e pagamentos (`lAdd`, `lUp`, `lDel`), `PUT /loan/rate` (`lRate`, rejeita negativo), CRUD de `receivables` (`rbAdd`, `rbSet`, `rbDel`) e `POST /receivables/:id/receive` (`rbRecv`, valor > 0).

- [ ] **Step 1:** Testes: `GET /loan?ref=` igual a `golden.loan[ref]`; taxa `-1` → 400; aporte com valor 0 → 400; receber valor 0 → 400 e valor válido cria o lançamento de receita com `rw`; `GET /receivables` traz o previsto do mês igual a `golden.receivables`.
- [ ] **Step 2:** Falhar, implementar, passar. Commit.

### Task 14: API de categorias, orçamento, cartões, devoluções e configurações

**Files:** Create: `src/server/repo/{categories,budgets,cards,devs,settings}.ts` e rotas em `src/app/api/v1/{categories,budgets,cards,devs,settings}/…`. Test: `tests/api/misc.test.ts`.

**Interfaces:** Produces: CRUD de categorias (nome único por tipo; renomear atualiza `transactions.category` na mesma transação), `PUT /budgets/:ym/:category`, CRUD de cartões e de `devs`, `GET/PUT /settings/:key` para `cfg`, `meta`, `open`, `ref`, `ms`, `GET /summary?year&month&person&net` devolvendo os agregados do domínio (totais, por categoria, saldos) para outros apps.

- [ ] **Step 1:** Testes: renomear categoria muda os lançamentos; categoria duplicada no mesmo tipo → 409; `PUT /budgets/2026-01/Moradia` persiste em centavos; `GET /summary?year=2026&month=3` igual a `golden.totals['2026-03']` e `byCategory`; `PUT /settings/cfg` mescla com `DEFCFG` como o app antigo.
- [ ] **Step 2:** Falhar, implementar, passar. Commit.

### Task 15: Backup, execução na LAN e resistência a queda

**Files:** Create: `scripts/backup.ts`, `scripts/serve.sh`, `deploy/com.meufinanceiro.plist` (launchd, sem segredos), `src/server/backup.ts`. Test: `tests/server/backup.test.ts`, `tests/server/crash.test.ts`.

**Interfaces:** Produces: `backupNow(db, dir, keep = 14): string` (`VACUUM INTO` num arquivo datado, apaga as mais antigas), `npm run backup`; o servidor agenda `backupNow` uma vez por dia; `restoreBackup` documentado no README. O token da interface e de apps vêm do Keychain/CLI, nunca de arquivo versionado.

- [ ] **Step 1:** Testes: após 16 execuções restam 14 arquivos; o backup abre como banco e `PRAGMA integrity_check` retorna `ok`; teste de queda: processo filho grava lançamentos em laço, é morto com `SIGKILL` no meio, e o banco reaberto passa em `integrity_check` e só tem lançamentos completos.
- [ ] **Step 2:** Falhar, implementar, passar.
- [ ] **Step 3:** Subir com `npm run build && npm start`, chamar `curl -i http://<IP-do-Mac>:3100/api/v1/transactions` de outro aparelho da rede e ver 401, e com token ver 200. Commit.

### Task 16: Interface — fundação

**Files:** Create: `src/app/(ui)/layout.tsx`, `src/app/(ui)/providers.tsx`, `src/ui/api.ts`, `src/ui/queryKeys.ts`, `src/ui/shell/{Sidebar,Topbar,Toast}.tsx`, `src/ui/theme.css` (variáveis de cor do app antigo, `:root[data-theme]`), `src/app/api/session/route.ts`, `src/app/(ui)/entrar/page.tsx`. Test: `tests/ui/api.test.tsx`, `tests/ui/session.test.ts`.

**Interfaces:** Produces: `apiFetch<T>(path, init?): Promise<T>` (envia `If-Match` a partir do `rev` do objeto, converte 409 em `ConflictError`), `queryKeys` por recurso (`['transactions', filters]`, `['agenda','occurrences',range]`, …), `POST /api/session` troca um token válido por cookie `httpOnly` (escolha minha: a interface usa a mesma autenticação por token, sem login de usuário), `useToast()`.

- [ ] **Step 1:** Testes: `apiFetch` com 409 lança `ConflictError`; `POST /api/session` com token inválido → 401 e sem cookie; com token válido define cookie `httpOnly` e `authenticate` aceita o cookie.
- [ ] **Step 2:** Falhar, implementar, passar. Navegação e tema com os mesmos grupos e rótulos da barra lateral do app antigo (`navHtml`).
- [ ] **Step 3:** Commit.

### Task 17: Interface — Lançamentos (`pDiario`)

**Files:** Create: `src/app/(ui)/lancamentos/page.tsx`, `src/ui/transactions/{TxTable,TxRow,Filters,QuickAdd,EditDialog,BulkBar}.tsx`, `src/ui/transactions/hooks.ts`. Test: `tests/ui/transactions.test.tsx`.

**Interfaces:** Consumes: Tasks 10, 11, 16. Produces: tela com filtro (período, tipo, categoria, status, pessoa, busca), linha de resumo (despesas, receitas, saldo), lançamento rápido, edição, duplicar, seleção em lote, desfazer exclusão.

- [ ] **Step 1:** Testes (Testing Library, API simulada): a linha de resumo mostra despesas, receitas e saldo iguais ao `golden.totals`; banco vazio mostra o cartão "Nada por aqui" com o botão "Novo lançamento"; lançamento rápido com valor 0 mostra "Informe um valor maior que zero."; excluir mostra "Desfazer" e desfazer recria o lançamento; 500 lançamentos renderizam sem truncar em 300 (lista virtualizada).
- [ ] **Step 2:** Falhar, implementar com `useQuery` por filtro e `useMutation` com invalidação de `['transactions']` e `['summary']`; passar. Commit.

### Task 18: Interface — Início, Painel, Mês, Análise e Categorias

**Files:** Create: `src/app/(ui)/{inicio,painel,mes,analise,categorias}/page.tsx`, `src/ui/charts/{Doughnut,StackedBar}.tsx`, `src/ui/period/PeriodProvider.tsx`. Test: `tests/ui/dashboards.test.tsx`.

**Interfaces:** Consumes: Tasks 6, 14. Produces: telas portadas de `pHome`, `pPainel`, `pMes`, `pAn`, `pCats`, com gráficos que destroem a instância do Chart.js ao desmontar e estado de período (`Y`, `M`, pessoa, "líquido") no `PeriodProvider`.

- [ ] **Step 1:** Testes: com o fixture, os cartões de totais do painel de 2026 igualam `golden.totals['2026']`; trocar o mês chama `GET /summary` com o mês novo; o gráfico chama `destroy()` ao desmontar (espiar o construtor).
- [ ] **Step 2:** Falhar, implementar, passar. Commit.

### Task 19: Interface — Agenda, Revisão e Conciliação

**Files:** Create: `src/app/(ui)/{agenda,revisao,conciliacao}/page.tsx`, `src/ui/agenda/{Calendar,Flow,Items,Holidays,OccurrenceRow}.tsx`. Test: `tests/ui/agenda.test.tsx`.

**Interfaces:** Consumes: Tasks 11, 12. Produces: telas portadas de `pAgenda` (calendário, fluxo, itens, feriados), `pRev`, `pConc`, pagar/desfazer/cancelar ocorrência, botão "Exportar .ics", avisos (`agAvisos`).

- [ ] **Step 1:** Testes: a lista de próximos 30 dias traz as ocorrências de `golden.occurrences`; "Pagar" chama `…/pay` e invalida `['agenda']` e `['transactions']`; ocorrência atrasada aparece com o rótulo "Atrasado Nd".
- [ ] **Step 2:** Falhar, implementar, passar. Commit.

### Task 20: Interface — A receber, Empréstimo e Cartão

**Files:** Create: `src/app/(ui)/{a-receber,emprestimo,cartao}/page.tsx`, `src/ui/{receivables,loan,cards}/…`. Test: `tests/ui/loan-cards.test.tsx`.

**Interfaces:** Consumes: Tasks 13, 14. Produces: telas portadas de `pReceber` + `pBulhoes`, `pEmp`, `pCartao`; confirmação de exclusão em dois cliques (`cf`) como no app antigo.

- [ ] **Step 1:** Testes: saldo do empréstimo exibido igual a `golden.loan[ref].balance` formatado; aporte novo atualiza a posição sem recarregar a página; primeiro clique em excluir pede confirmação e o segundo, em até 3 s, exclui.
- [ ] **Step 2:** Falhar, implementar, passar. Commit.

### Task 21: Interface — Dados, Configurações e Ajuda

**Files:** Create: `src/app/(ui)/{dados,configuracoes,ajuda}/page.tsx`, `src/app/api/v1/export/backup/route.ts`, `src/app/api/v1/export/xlsx/route.ts`, `src/ui/data/…`. Test: `tests/ui/data.test.tsx`, `tests/api/export.test.ts`.

**Interfaces:** Produces: `GET /export/backup` devolve o JSON no formato do app antigo (`exportLegacy`); `GET /export/xlsx` replica `exp()` (mesmas abas e colunas); tela Dados com os dois botões e o aviso de dias desde o último backup (`meta.lastBackup`); Configurações com tema, cor, densidade, fonte (`DEFCFG`); gerenciamento de tokens (criar mostra o valor uma vez, revogar).

- [ ] **Step 1:** Testes: `GET /export/backup` re-importado dá o mesmo banco (round-trip); o xlsx tem a aba "Lançamentos" com o cabeçalho `Data, Descrição, Tipo, Categoria, Pessoa, Pagamento, Valor, Status`; criar token mostra o valor uma única vez; revogar faz a próxima chamada com ele dar 401.
- [ ] **Step 2:** Falhar, implementar (SheetJS carregado com `import()` dinâmico), passar. Commit.

### Task 22: Virada (cutover)

**Files:** Create: `docs/cutover.md`, `tests/e2e/parity.test.ts`. Modify: `README.md`.

**Interfaces:** Consumes: tudo acima. Produces: checklist de virada e teste de paridade ponta a ponta.

- [ ] **Step 1:** Teste `parity` (roda só com `FINANCEIRO_REAL_BACKUP` definido, e **falha** com mensagem clara se faltar em vez de pular em silêncio no comando `npm run test:parity`): importa o backup real, chama `/summary`, `/loan`, `/agenda/occurrences` e compara com o golden gerado do app antigo para o mesmo backup. Falha em qualquer diferença de 1 centavo.
- [ ] **Step 2:** Rodar com o backup real. Corrigir divergências no domínio antes de seguir.
- [ ] **Step 3:** Escrever `docs/cutover.md`: gerar o backup final, congelar edições no HTML antigo, importar, rodar `test:parity`, criar tokens dos outros apps, ligar o `launchd`, guardar o HTML antigo como somente leitura.
- [ ] **Step 4:** Commit. **Fim da Etapa 1.**

---

# Etapa 2: otimizar

### Task 23: Servidor — consultas, conexão e memória

**Files:** Modify: `src/server/repo/transactions.ts`, `src/server/db/index.ts`, `src/app/api/v1/export/*`. Create: `tests/perf/queries.test.ts`, `scripts/seed-large.ts`.

**Interfaces:** Produces: nenhuma API nova; consultas com statements preparados reutilizados; exportações em fluxo (`ReadableStream`).

- [ ] **Step 1:** Teste: com 200 mil lançamentos sintéticos, `EXPLAIN QUERY PLAN` das consultas de listagem e de `/summary` usa índice (não `SCAN transactions`); `GET /transactions?limit=50` nunca devolve mais de 50 linhas; o `getDb()` repetido 1.000 vezes (simulando recarga do modo dev) mantém um único handle aberto.
- [ ] **Step 2:** Falhar, ajustar índices e consultas, trocar a montagem em memória do backup/Excel por fluxo; teste de memória: exportar 200 mil lançamentos mantém o pico de heap abaixo de 150 MB (medido com `process.memoryUsage()`).
- [ ] **Step 3:** Passar. Commit.

### Task 24: Interface — estado, rerenderização e dado obsoleto

**Files:** Modify: hooks em `src/ui/**/hooks.ts`, `src/ui/queryKeys.ts`, `src/ui/period/PeriodProvider.tsx`. Create: `tests/ui/staleness.test.tsx`, `tests/ui/renders.test.tsx`.

**Interfaces:** Produces: regra do projeto — dado do servidor vive só no cache do TanStack Query (nada de copiar para `useState`), `select` para fatias, `useMemo`/seletores para derivados, `staleTime` e `refetchOnWindowFocus` definidos, mutações com atualização otimista e reversão em erro, `PeriodProvider` dividido em contextos por valor.

- [ ] **Step 1:** Testes: (a) um registro alterado por outro cliente via API aparece na tela ao focar a janela (`refetchOnWindowFocus`); (b) mutação que falha com 409 reverte o valor otimista e mostra "Alguém alterou este registro; recarregamos."; (c) com `React.Profiler`, digitar na busca de lançamentos não rerenderiza a barra lateral nem os gráficos (contagem de commits fica em 0 fora da lista); (d) trocar o mês não rerenderiza componentes que dependem só da pessoa.
- [ ] **Step 2:** Falhar, aplicar `select`, memoização, divisão de contexto e chaves de consulta por recurso; passar.
- [ ] **Step 3:** Medir antes e depois com o Profiler nas telas Lançamentos, Painel e Agenda e anotar os números em `docs/perf.md`. Commit.

### Task 25: Interface — pacote JS e vazamentos

**Files:** Modify: `src/ui/charts/*`, `src/ui/data/*`, `next.config.ts`. Create: `scripts/check-bundle.mjs`, `tests/ui/leaks.test.tsx`.

**Interfaces:** Produces: Chart.js carregado por `import()` só nas telas com gráfico; SheetJS só ao clicar em "Baixar Excel"; `npm run check-bundle` falha se o JS de primeira carga de `/lancamentos` passar de **200 kB** gzip (limite meu, ajustável).

- [ ] **Step 1:** Testes: navegar 50 vezes entre Painel e Lançamentos deixa 0 instâncias de gráfico vivas (espiar `destroy`); listeners de `window` adicionados por componentes são removidos ao desmontar; `check-bundle` falha num build de teste que importa `xlsx` estaticamente.
- [ ] **Step 2:** Falhar, aplicar imports dinâmicos e limpeza em `useEffect`, passar; rodar `npm run build && npm run check-bundle`. Commit. **Fim da Etapa 2.**
