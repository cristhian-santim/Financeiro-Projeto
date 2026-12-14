# Desempenho, memória e dado obsoleto

Números medidos neste repositório (Node 26, jsdom, SQLite em memória). São referência de ordem de grandeza e de regressão, não promessa de tempo no seu Mac.

## Regras do projeto (interface)

1. **Dado do servidor vive só no cache do TanStack Query.** Nada de copiar linha do servidor para `useState`. A única exceção é o rascunho do formulário de edição (`EditDialog`), que é o que a pessoa está digitando.
2. **Fatias com `select`, derivados com `useMemo`.** Ex.: `useCategories` devolve só `items`; `useColors` memoiza o `Map` (os gráficos dependem da referência).
3. **`staleTime` de 15 s, `refetchOnWindowFocus` e `refetchOnReconnect` ligados** (`src/ui/queryClient.ts`), porque outros apps também gravam. Teste: `tests/ui/staleness.test.tsx`.
4. **Mutações são otimistas, com reversão.** `useTxActions().update` troca o valor nas listas em cache na hora (`patchCachedTx`); se a API recusa, o valor antigo volta, a tela mostra "Alguém alterou este registro; recarregamos." (409) e a lista é recarregada.
5. **O período é dividido em contextos por valor** (`src/ui/period/PeriodProvider.tsx`): `useYear`, `useMonth`, `usePerson`, `useNet` e `usePeriodActions` (função estável). Use o hook mais estreito que a tela precisa; `usePeriod()` (tudo) existe para código de teste e renderiza a cada mudança. Pedir o mesmo período de novo não muda o estado.
6. **Chaves de consulta por recurso** (`src/ui/queryKeys.ts`): invalidar uma família (`all.transactions`, `all.summary`…) não toca as outras.

## Servidor (Task 23)

| O quê | Resultado |
|---|---|
| `EXPLAIN QUERY PLAN` da listagem (sem filtro, período, categoria, status, tipo, cursor) e das leituras do `/summary`, com 200 mil lançamentos | todas usam índice (`tx_d`, `tx_c`, `tx_ps`) |
| `GET /transactions?limit=50` | no máximo 50 linhas; `limit` acima de 500 é cortado em 500 |
| `getDb()` 1.000 vezes, com recarga de módulo a cada 100 | 1 handle aberto |
| Statements | preparados uma vez por texto de SQL e reaproveitados (`prepared()` em `src/server/db`) |
| `/summary` | lê só o ano, o mês anterior e o mês de hoje por faixa de data, mais agregados em SQL para o saldo de abertura; antes lia o banco inteiro |
| Backup JSON, 200 mil lançamentos, em fluxo | pico de heap do JS ≈ 64 MB (limite do teste: 150 MB) |
| Excel (.xlsx), 200 mil lançamentos, em fluxo | pico de heap do JS ≈ 68 MB (limite do teste: 150 MB) |

A linha de base do processo de teste já ocupa ≈ 60 MB de heap: o custo da exportação em si é pequeno e não cresce com o número de lançamentos.

Ainda carregam todos os lançamentos (`readState` completo): `/receivables?ym=`, `/agenda/occurrences` (precisa casar lançamentos soltos), as operações de `txOps` e a materialização do cartão. Com centenas de milhares de linhas, são os próximos candidatos.

Para medir você mesmo: `FINANCEIRO_DATA_DIR=/tmp/fin-grande npm run seed:large -- 200000` e suba o app apontando para essa pasta (o script se recusa a rodar sem `FINANCEIRO_DATA_DIR`, para nunca tocar nos dados reais).

## Renderização (Task 24)

Medido com `React.Profiler` (`tests/ui/perf-measure.test.tsx`, roda só com `PERF_REPORT=1`), mediana de 3 execuções, banco do fixture + 2.000 lançamentos sintéticos, a mesma medição no código de antes (commit `505e139`) e no de depois. "Commits com trabalho" = atualizações em que algum componente abaixo do Profiler de fato renderizou (≥ 0,1 ms); "ms" = soma do tempo de render.

| Tela | Interação | Antes | Depois |
|---|---|---|---|
| Lançamentos | digitar "aluguel" na busca (6 teclas) | 7 commits, 21,5 ms | 7 commits, 22,6 ms |
| Lançamentos | trocar o mês 3 vezes | 8 commits, 16,7 ms | 8 commits, 18,8 ms |
| Lançamentos | trocar a pessoa 2 vezes | 3 commits, 9,8 ms | 3 commits, 13,3 ms |
| Painel | trocar o mês 3 vezes (o painel é do ano) | **3 commits, 3,8 ms** | **0 commits, 0 ms** |
| Painel | trocar a pessoa 2 vezes | 3 commits, 4,8 ms | 3 commits, 5,0 ms |
| Agenda | trocar o mês 3 vezes | 5 commits, 15,4 ms | 5 commits, 16,3 ms |
| Agenda | trocar a pessoa 2 vezes (a agenda não filtra por pessoa) | **2 commits, 5,6 ms** | **0 commits, 0 ms** |

Leitura honesta:

- O ganho está onde a tela **não usava** o valor que mudou: o Painel deixou de renderizar quando só o mês muda, e a Agenda quando só a pessoa muda. As demais interações dependem do valor que mudou e renderizam o mesmo número de vezes (as diferenças de ms estão dentro da variação entre execuções).
- Digitar na busca de Lançamentos já não renderizava a barra lateral, a barra superior nem os gráficos: o texto vive no estado local do filtro e só chega à lista depois de 250 ms parado. A mudança de agora é um teste que garante isso (`tests/ui/renders.test.tsx`), não um ganho de tempo.
- Os commits de Lançamentos incluem a busca de dados que cada interação dispara (a lista é rebuscada ao mudar período ou filtro).
- Um `Profiler` por fora não enxerga um filho que só releu o contexto; por isso a medição o coloca dentro de um componente que lê o período inteiro (explicado no cabeçalho do arquivo).

## Testes que guardam isso

- `tests/perf/queries.test.ts`, `tests/perf/exports.test.ts`: índices, limite, handle único, statements, fluxo e memória.
- `tests/ui/staleness.test.tsx`: dado de outro cliente ao focar a janela, otimista + 409.
- `tests/ui/renders.test.tsx`: barra lateral/superior/gráficos parados ao digitar; contextos por valor; telas que só relêem o que usam.

## Pacote JS e vazamentos (Task 25)

- `npm run build && npm run check-bundle` confere o JS de primeira carga de `/lancamentos` (lido de `.next/diagnostics/route-bundle-stats.json`): **166,5 kB gzip em 11 arquivos**, limite de **200 kB** (ajustável: `--limit-kb`, e `--route` para vigiar outras rotas). Também falha se Chart.js ou SheetJS aparecerem no primeiro carregamento. Ambos só entram por `import()`: o Chart.js quando um gráfico monta (`ChartCanvas`) e o SheetJS ao clicar em "Exportar lista".
- `tests/ui/check-bundle.test.ts` prova o verificador com builds de teste feitos com esbuild: passa num pacote pequeno e falha ao importar `xlsx` ou `chart.js` de forma estática ou ao passar do limite.
- `tests/ui/leaks.test.tsx`: 50 idas e vindas entre Painel e Lançamentos deixam 0 gráficos vivos (cada `destroy` espiado); sair da tela ou trocar a configuração antes de a biblioteca carregar não cria gráfico órfão; todo ouvinte de `window`/`document` adicionado pelos atalhos globais e pelo diálogo de edição é removido ao desmontar.
