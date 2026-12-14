# Meu Financeiro: migração para Next.js com banco SQLite e API na LAN

Data: 2026-12-14. Status: aguardando aprovação.

## Intenção e porquê

O Meu Financeiro é um app pessoal de finanças. Hoje é um único arquivo HTML (`~/Downloads/Meu-Financeiro.html`, 1,4 MB) em JavaScript puro: as telas são strings HTML remontadas por um `render()` global, o estado é uma variável global `S`, e a persistência é o IndexedDB do navegador (com cópia opcional em arquivo via File System Access). O SheetJS e o Chart.js vão embutidos.

O dono quer:

1. **Acesso pela LAN por outros apps**, ou seja, uma API.
2. **Um banco mais confiável e veloz** que o armazenamento do navegador.
3. Depois da migração, **blindar o app** contra problemas de memória, processamento, rerenderização e dado obsoleto.

O Next.js entra como servidor (API + interface). Hoje não há React nem servidor.

## Objetivos

- App em Next.js (App Router) + TypeScript, rodando num Mac na rede local.
- Banco SQLite (arquivo único, modo WAL), com tabelas relacionais de verdade.
- API REST autenticada por token, usável por outros apps da LAN.
- Paridade funcional com o app atual: mesmas telas, mesmas regras, mesmos números.
- Importação única do estado vivo do app atual para o banco novo.
- Backup automático do arquivo do banco.
- Etapa de otimização (ver abaixo), com medição.

## Não-objetivos

- Multiusuário, contas de usuário, login por pessoa.
- Nuvem, acesso fora da casa, Postgres, Docker.
- Redesenhar o visual ou mudar regras de negócio.
- App nativo mobile.

## Anti-objetivos (seria fracasso mesmo se "funcionar")

- Qualquer número diferente do app atual no mesmo conjunto de dados.
- Dados financeiros reais dentro do repositório git (o `seed` do HTML tem dados reais).
- API aberta na LAN sem token.
- Mudar uma regra de negócio em silêncio durante a portagem.

## Restrições e fatos encontrados

- Os dados estão em `S`, com estas partes: `cats` (22 categorias), `tx` (~1.136 lançamentos), `cards` (33 parcelamentos), `dev`, `bud` (orçamento por mês e categoria), `open` (saldo inicial por ano), `ref`, `ms`, `meta`, `cfg`, e também `ag` (agenda), `loan` (empréstimo com aportes e pagamentos), `rb` (a receber) e `log` (auditoria, limitada a 600 entradas). O significado exato de `dev`, `ref` e `ms` precisa ser lido no código.
- **O `seed` do HTML é um retrato antigo.** O estado vivo está no IndexedDB do navegador do dono (e possivelmente no arquivo da cópia opcional). A importação tem que partir do estado vivo, exportado como JSON pelo app atual, não do seed.
- **O app atual já exporta o estado inteiro:** aba Dados → botão de backup, que baixa `backup-financeiro-AAAA-MM-DD.json` com o `S` completo (e há restauração a partir desse arquivo). Esse arquivo é a fonte do importador e dos testes de caracterização. Antes de começar, o dono gera um backup atual e o coloca numa pasta fora do repositório (sugestão: `~/Documents/meu-financeiro-dados/`). O HTML atual não precisa ser alterado.
- **O SheetJS só exporta.** O app gera Excel (aba Dados) e `.ics` da agenda; não existe leitura de planilha. Portar essas duas exportações e não criar importação.
- O estado vivo já passou pelas migrações `mig2` a `mig7`. A importação recebe estado já migrado; as migrações antigas não precisam ser portadas, só a verificação de versão.
- As regras de negócio são funções puras (ocorrências da agenda, feriados, saldo do empréstimo, ajuste de recebíveis, saldos, status de pagamento). Dá para portar e testar isoladamente.
- Operações como `agPay`, `setPs` e `batch` mexem em várias partes do estado de uma vez. No servidor precisam ser transações.
- Não existe hoje nenhuma chamada de rede e nenhum teste automatizado.

## Abordagens consideradas

- **A. Next.js + SQLite relacional (escolhida pelo dono).** Sem serviço extra, rápido, backup é copiar arquivo, outros apps consultam por lançamento. Custo: um único processo escreve, o que não pesa para uso pessoal.
- **B. Next.js + Postgres em Docker.** Aguenta muita escrita simultânea, mas exige um container sempre ligado. Exagero aqui.
- **C. Next.js + SQLite guardando o estado inteiro como um JSON.** Porta mais curta, mas regrava tudo a cada mudança, dois apps se sobrescrevem e ninguém consulta por lançamento. Contraria o objetivo.

## Decisões já tomadas pelo dono

- Next.js com SQLite relacional (abordagem A).
- Migrar primeiro, otimizar depois.

## Minhas escolhas (o dono pode corrigir)

- **Local do projeto:** `~/Documents/git/meu-financeiro`.
- **Dinheiro como inteiro em centavos** no banco e na API, para não carregar erro de ponto flutuante nem dar números diferentes para outros apps.
- **Stack:** TypeScript, Drizzle ORM com better-sqlite3, TanStack Query na interface, Vitest nos testes, Chart.js mantido.
- **Regras de negócio em módulo puro** (`domain/`), usado pelo servidor e pela interface, sem acesso a banco.
- **Operações compostas** (pagar uma ocorrência da agenda, mudar status em lote, parcelamentos) viram endpoints que rodam numa transação.
- **Controle de conflito:** cada registro tem `rev`; escrita com `If-Match` devolve 409 se outro cliente alterou antes.
- **Token:** `Authorization: Bearer`, valor em variável de ambiente (Keychain do macOS, nunca em arquivo versionado). O servidor escuta em `0.0.0.0` numa porta fixa.
- **HTTP simples na LAN**, com o token. Aceito porque é rede doméstica; HTTPS fica como evolução.
- **Backup:** cópia consistente do arquivo (`VACUUM INTO`) uma vez por dia, mantendo as últimas N, fora do git.
- **Paridade de números:** o app atual é a referência. O módulo `domain/` replica os pontos em que ele arredonda; comparação exata em centavos. Diferença de 1 centavo conta como falha a investigar, não como tolerância.
- **Virada única (cutover):** o importador é idempotente (apaga e reimporta o backup) e pode ser repetido até a virada. Depois da virada o HTML antigo deixa de receber edições. Isso exige o dono aceitar uma janela sem editar no app antigo.
- **Histórico (`log`):** importado como histórico e mantido no servidor como trilha de auditoria; toda escrita (inclusive de outros apps) grava a entrada na mesma transação, com o nome do app de origem.
- **API:** cobre todos os recursos (lançamentos, agenda, empréstimo, a receber, cartões, categorias, orçamento), começando por lançamentos.
- **Tokens por app:** um token por aplicativo, guardado com hash numa tabela, com nome e revogação; trocar um não afeta os outros.
- **`If-Match` obrigatório** em PUT, PATCH e DELETE (sem ele, 428). Criação não precisa.
- **Dados reais** só na pasta de dados do app (fora do repositório, listada no `.gitignore`).

## Etapas

**Etapa 1: migrar**

1. *Fundação.* Repositório, TypeScript, esquema do banco, módulo `domain/` portado. Testes de caracterização: rodar o app atual sobre o retrato real dos dados e guardar saídas de referência (totais por mês e categoria, saldo do empréstimo, ocorrências da agenda, saldos). O módulo novo tem que reproduzir tudo.
2. *Servidor.* Banco, importador do JSON do estado vivo, API REST com token, controle de conflito, backup diário.
3. *Interface.* Portar as telas uma a uma (painel, lançamentos, agenda, a receber, empréstimo, cartões, configurações), lendo e gravando pela API. Incluir as exportações para Excel e `.ics`.

**Etapa 2: otimizar**

Servidor:
- índices em data, categoria e status dos lançamentos;
- consultas paginadas e filtradas, sem carregar o estado inteiro;
- statements preparados e uma única conexão ao banco (cuidado com duplicação no modo dev);
- exportação em fluxo;
- nenhum cache sem limite.

Interface:
- dados do servidor só no cache do TanStack Query (nunca copiados para `useState`), para não haver estado obsoleto;
- chaves de consulta por recurso e invalidação depois de cada mutação, com atualização otimista e reversão em erro;
- valores derivados com seletores ou `useMemo`;
- componentes que assinam só o que usam;
- listas longas virtualizadas;
- Chart.js e SheetJS com import dinâmico, e gráficos destruídos ao desmontar;
- medição com React Profiler antes e depois, nas telas principais.

## Como saberemos que deu certo

- Mesmo retrato de dados, mesmos números do app antigo (testes de caracterização passando).
- Um outro app na LAN lê e grava lançamentos com o token; sem token, recebe 401.
- Derrubar o processo no meio de uma escrita não corrompe o banco.
- Duas escritas concorrentes no mesmo registro: a segunda recebe 409, não sobrescreve.
- Perfil de renderização mostra que digitar ou filtrar numa tela não rerenderiza as outras.

## Deixado para quem for construir

- Esquema exato das tabelas e o significado de `dev`, `ref`, `ms`.
- Formato e documentação da API (por exemplo OpenAPI).
- Onde gerar o Excel: no cliente com import dinâmico ou no servidor.
- Como manter o servidor de pé no Mac (launchd, pm2) e a porta.
- Estratégia de rollback entre as telas portadas.
