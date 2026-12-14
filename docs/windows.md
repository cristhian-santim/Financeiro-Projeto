# Meu Financeiro no Windows — passo a passo

Siga **na ordem**. Cada passo diz o que você deve ver quando deu certo. Se algo diferente aparecer, tire um **print da janela inteira** e mande para quem está ajudando (veja "Deu erro" no fim).

> Tempo total na primeira vez: uns 15 minutos. Nas próximas, é só dar dois cliques no `1-iniciar`.

---

## PASSO 1 — Instalar o Node.js e o Git (só uma vez)

Os dois são programas gratuitos. A forma mais fácil:

1. Aperte a tecla **Windows**, digite **PowerShell** e clique em **Windows PowerShell** (não precisa ser administrador).
2. Cole **uma linha de cada vez** e aperte Enter (se perguntar "Y/N" ou "aceita os termos", responda `Y`):

   ```powershell
   winget install OpenJS.NodeJS.LTS
   ```
   ```powershell
   winget install Git.Git
   ```

3. **Feche o PowerShell e abra de novo** (isso é obrigatório, senão ele não "enxerga" o que acabou de instalar).
4. Confira. Cole e Enter:

   ```powershell
   node -v
   ```

   Deve aparecer um número como `v22.x.x` ou `v24.x.x`. **Se aparecer erro ("não é reconhecido")**, reinicie o computador e tente de novo.

> Se o `winget` não existir no seu Windows, baixe o instalador **"LTS"** em nodejs.org e o do Git em git-scm.com, e instale clicando em "Next" até o fim.

---

## PASSO 2 — Baixar o app (só uma vez)

No PowerShell (novo, aberto depois do Passo 1). Isto cria a pasta `Financeiro-Projeto` dentro de **Documentos**:

```powershell
cd $HOME\Documents
git clone https://github.com/cristhian-santim/Financeiro-Projeto.git
```

Deve terminar sem erro, e a pasta aparece em **Documentos → Financeiro-Projeto**.

> Para pegar atualizações depois: `cd $HOME\Documents\Financeiro-Projeto` e `git pull`.

---

## PASSO 3 — Ligar o app

1. Abra a pasta **Documentos → Financeiro-Projeto → windows**.
2. Dê **dois cliques em `1-iniciar`** (o arquivo com ícone de engrenagem, `1-iniciar.bat`).
   - Se o Windows disser **"O Windows protegeu o computador"**: clique em **Mais informações → Executar assim mesmo**.
3. Abre uma janela preta. Ela vai mostrar `[1/3]`, `[2/3]`, `[3/3]`. **A primeira vez demora vários minutos** (o `[1/3]` fica um tempo parecendo parado: é normal, espere).
4. Quando aparecer **`Ready`** (ou `Local: http://localhost:3100`), o navegador abre sozinho numa página **"Entrar"**.

⚠️ **Não feche a janela preta.** Ela É o app: fechou, o app para. (Pode minimizar.)

Os dados ficam em `C:\meu-financeiro-dados` (de propósito **fora** de Documentos: o OneDrive estraga o banco de dados se ele ficar numa pasta sincronizada). **É a mesma pasta para o `1-iniciar`, para o `npm run serve` e para os comandos de token/importar**, então o token criado por um vale para os outros.

---

## PASSO 4 — Criar a senha (token) para entrar

A tela "Entrar" pede um **token**. Para criar:

1. Na pasta `windows`, dê dois cliques em **`2-criar-token`**.
2. Aperte **Enter** (usa o nome "navegador").
3. Aparece uma linha começando com **`fin_`**, assim: `fin_AbC123...`. **Ela só aparece uma vez.**
4. Selecione essa linha com o mouse, aperte **Enter** para copiar, e **cole na página "Entrar"** (clique no campo e `Ctrl+V`).
5. Guarde o token também num lugar seguro (gerenciador de senhas). **Não mande o token em grupo/e-mail.**

Pronto, o app abre. Ele está vazio até você importar os dados (Passo 5; na tela de Lançamentos também aparece um link para isso).

---

## PASSO 5 — Trazer os dados do app antigo (pelo próprio app)

1. Receba o arquivo de backup **`.json`** de quem tem os dados (por pen drive, WhatsApp ou e-mail; **não** pelo GitHub) e salve, por exemplo, na Área de Trabalho. Quem tem o app antigo gera esse arquivo em **Dados → backup**.
2. Com o app ligado e aberto no navegador, clique em **Dados** (menu da esquerda) e role até o cartão **"Importar backup (.json)"**.
3. Clique em **Escolher arquivo** e selecione o `.json`.
4. Aparece uma caixa dizendo quantos lançamentos o arquivo tem. Confira e clique em **Substituir tudo**.
5. Pronto: aparece "Backup importado". Vá em **Lançamentos** para ver os dados.

Isso **substitui** o que estiver no app (se estiver vazio, sem problema) e, antes, guarda uma cópia do banco atual na pasta de backups. Se der erro, a mensagem diz o motivo e nada é alterado.

> O `3-importar-backup` (arrastar o arquivo) continua existindo para quem preferir, mas **o caminho pelo app é o mais fácil**.

---

## Usar no dia a dia

- Ligar: dois cliques em **`1-iniciar`**. Abrir no navegador: **http://localhost:3100**.
- Desligar: feche a janela preta.
- Os backups automáticos ficam em `C:\meu-financeiro-dados\backups`. De vez em quando copie essa pasta para um pen drive ou nuvem.

## Usar de outros aparelhos (celular, outro PC) — opcional

1. Botão **direito** em **`4-liberar-rede`** → **Executar como administrador** (só uma vez).
2. Descubra o IP do PC: PowerShell → `ipconfig` → linha **Endereço IPv4** (algo como `192.168.0.15`).
3. No outro aparelho (na mesma rede Wi-Fi), abra `http://192.168.0.15:3100` (com o seu IP).

> Cada computador tem o **seu próprio banco**. Para duas pessoas verem os mesmos dados, **um** computador fica ligado com o app e o outro acessa pelo navegador (como acima). Não compartilhe o arquivo do banco por OneDrive/rede.

---

## Deu erro

| O que apareceu | O que fazer |
|---|---|
| `node` / `npm` "não é reconhecido" | Você não fechou e reabriu o PowerShell/janela depois do Passo 1. Feche tudo e abra de novo; se persistir, reinicie o PC. |
| Erro vermelho com `gyp`, `python`, `Visual Studio`, `node-gyp` durante o `[1/3]` | O banco precisou ser compilado. Instale as ferramentas: PowerShell → `winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"` (demora e é grande) e rode `1-iniciar` de novo. **Mande o print antes**: talvez outra versão do Node resolva mais rápido. |
| `EADDRINUSE` ou "porta 3100 em uso" | O app já está ligado em outra janela. Feche a outra e tente de novo. |
| Navegador abre mas diz "não foi possível conectar" | Esperou menos que o necessário: espere aparecer `Ready` na janela preta e recarregue a página (F5). |
| "Token inválido" na tela Entrar (token criado por outro jeito) | O token só vale para o banco onde foi criado. Crie de novo com `2-criar-token` (mesmo banco do `1-iniciar`) e compare a linha `Banco: …` com `dados em …` na janela do servidor. |
| "Token inválido" na tela Entrar | Copie de novo a linha inteira que começa com `fin_` (sem espaços). Se perdeu o token, rode `2-criar-token` de novo com **outro nome** (ex.: `navegador2`). |
| Qualquer outra coisa | Print da janela preta **inteira** (use `Win+Shift+S`) e mande. |

## Para quem for ajudar (referência)

- Comandos equivalentes no PowerShell, na pasta do projeto: `npm install`, `npm run build`, `npm run serve`, `npm run token:create -- <nome>`, `npm run import -- <arquivo.json>`, `npm run backup`.
- Variável de dados: `FINANCEIRO_DATA_DIR`; sem ela o padrão no Windows é `C:\meu-financeiro-dados` para o servidor e para todos os comandos. O servidor imprime `Meu Financeiro: dados em …` ao iniciar e `token:create` imprime `Banco: …`: se o token "não vale", compare esses dois caminhos.
- Testes: `npm test` (2 testes só-Unix são pulados no Windows). Paridade: `$env:FINANCEIRO_REAL_BACKUP="C:\...\backup.json"; npm run test:parity`.
- Subir ao entrar no Windows: Agendador de Tarefas com ação `windows\1-iniciar.bat`, gatilho "Ao fazer logon".
- Restaurar backup (app parado): renomear `financeiro.db`, apagar `financeiro.db-wal` e `-shm`, copiar `backups\financeiro-AAAAMMDD-HHMMSS-mmm.db` para `financeiro.db`.
