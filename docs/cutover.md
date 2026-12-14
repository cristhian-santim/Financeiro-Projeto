# Virada: do HTML antigo para o Meu Financeiro (Next.js + SQLite)

Faça na ordem. Nada aqui apaga o HTML antigo; ele fica como plano B até o fim.

Os dados reais **nunca** entram no git: o backup, o HTML antigo e o banco ficam em `~/Documents/meu-financeiro-dados/` (ou `FINANCEIRO_DATA_DIR`).

## 1. Gerar o backup final

1. Abra o app antigo (`Meu-Financeiro.html`) **no mesmo navegador de sempre** e espere carregar. É ao abrir que ele aplica as migrações internas (`v2` a `v7`); um backup tirado de uma versão antiga importa, mas os números não batem.
2. Em *Ajustes › Dados e backup*, clique em **Baixar backup (.json)**.
3. Mova o arquivo para fora do repositório: `~/Documents/meu-financeiro-dados/backup-final.json`.

## 2. Congelar o HTML antigo

A partir daqui, **não lance mais nada no HTML antigo** (tudo o que entrar nele depois do backup se perde na virada). Se precisar lançar algo antes de terminar, volte ao passo 1.

## 3. Importar

```bash
cd <este repositório>
npm install && npm run build
npm run import -- ~/Documents/meu-financeiro-dados/backup-final.json
```

O comando imprime o que importou. Se avisar que o backup "não passou pelas migrações", volte ao passo 1.
Importar duas vezes dá o mesmo banco, mas **substitui** o que já estiver nele: faça isso só com o banco recém-criado.

## 4. Conferir a paridade

```bash
FINANCEIRO_REAL_BACKUP=~/Documents/meu-financeiro-dados/backup-final.json npm run test:parity
```

O teste gera os números de referência a partir do **próprio app antigo** (`tools/legacy-golden/generate.mjs`, com a data congelada em 14/12/2026) e compara com a API, em centavos: totais e categorias de cada mês e ano (bruto e líquido), saldos, pago/recebido, empréstimo, agenda e a receber. **Diferença de 1 centavo é falha.**

- Sem `FINANCEIRO_REAL_BACKUP` o comando falha com a explicação (não pula em silêncio).
- O HTML antigo é procurado em `<pasta de dados>/Meu-Financeiro.legacy.html`; use `FINANCEIRO_LEGACY_HTML=<arquivo>` para outro caminho. Para reaproveitar um golden já gerado: `FINANCEIRO_GOLDEN=<golden.json>`.
- Se algo divergir, **não vire**: o relatório mostra a chave (ex.: `totais 2026-03`) com o valor novo e o antigo. Corrija no domínio (`src/domain/`) e rode de novo.

Feito com os dados do repositório de teste (o estado já migrado do backup real mais antigo): 6 de 6 comparações iguais. Com o backup final, rode você mesmo: é o que vale.

## 5. Tokens dos outros apps

Na interface, *Configurações › Apps e tokens*, ou pelo terminal:

```bash
npm run token:create -- <nome-do-app>     # o valor aparece uma única vez
npm run token:revoke -- <nome-do-app>
```

Guarde cada token no Keychain (ou no cofre do app que vai usá-lo), nunca em arquivo ou no git. Chamada: `Authorization: Bearer <token>` em `http://<IP-do-Mac>:3100/api/v1/...`. A interface entra com um token (tela de entrada): crie um para você, por exemplo `interface`.

## 6. Ligar o launchd

```bash
cp deploy/com.meufinanceiro.plist ~/Library/LaunchAgents/
# troque CAMINHO_DO_REPO pelo caminho absoluto deste repositório (2 lugares), depois:
launchctl load ~/Library/LaunchAgents/com.meufinanceiro.plist
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3100/entrar     # 200
```

Backup diário automático: já vem ligado (`README`, seção Backup). Leve a pasta `backups/` para outro disco de vez em quando.

## 7. Guardar o HTML antigo somente leitura

```bash
mkdir -p ~/Documents/meu-financeiro-dados
cp ~/Downloads/Meu-Financeiro.html ~/Documents/meu-financeiro-dados/Meu-Financeiro.legacy.html
chmod a-w ~/Documents/meu-financeiro-dados/Meu-Financeiro.legacy.html
```

Ele continua sendo a referência do `test:parity`. Não lance mais nada nele.

## Se algo der errado

- O HTML antigo e o `backup-final.json` continuam intactos (a importação só lê o arquivo). Pare o servidor (`launchctl unload ...`), apague o banco (`financeiro.db*` na pasta de dados) e recomece do passo 3.
- Para voltar de vez ao HTML antigo, lance de novo o que tiver entrado no app novo desde a virada (a interface baixa um backup no mesmo formato em *Dados e backup*, útil para conferir).
