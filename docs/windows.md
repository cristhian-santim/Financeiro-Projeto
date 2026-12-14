# Rodar no Windows

O app é Node + SQLite e roda igual no Windows, macOS e Linux. O que muda é só como você sobe o servidor e onde ficam os dados.

## Pré-requisitos

- **Node.js 22 ou mais novo** (o projeto foi desenvolvido no Node 26; use a mesma versão principal, se der) e **Git**.
- O banco usa `better-sqlite3`, que traz binário pronto para o Windows nas versões atuais do Node. Se o `npm install` pedir compilação, instale as "Ferramentas de Build do Visual Studio" (carga de trabalho "Desenvolvimento para desktop com C++") e rode de novo.

## Primeira vez

PowerShell, na pasta do projeto:

```powershell
git clone https://github.com/cristhian-santim/Financeiro-Projeto.git
cd Financeiro-Projeto
npm install
npm run build
```

## Onde ficam os dados (importante)

O padrão é `Documentos\meu-financeiro-dados`. No Windows, **Documentos costuma ser sincronizado pelo OneDrive**, que corrompe um banco SQLite em uso (ele mexe nos arquivos `-wal` e `-shm`). Escolha uma pasta fora do OneDrive, por exemplo `C:\meu-financeiro-dados`:

```powershell
setx FINANCEIRO_DATA_DIR "C:\meu-financeiro-dados"     # vale para novos terminais; abra um novo PowerShell depois
# só neste terminal:  $env:FINANCEIRO_DATA_DIR = "C:\meu-financeiro-dados"
```

Não coloque a pasta de dados dentro do repositório nem em pasta sincronizada. Os backups diários ficam em `backups\` dentro dela; leve-os de vez em quando para outro disco ou nuvem.

## Subir o servidor

```powershell
npm run serve        # faz o build se faltar e sobe em http://localhost:3100 (escuta em 0.0.0.0)
```

Para outros aparelhos da casa acessarem (celular, outro PC), libere a porta no Firewall do Windows, uma vez, num PowerShell **como administrador**:

```powershell
New-NetFirewallRule -DisplayName "Meu Financeiro" -Direction Inbound -Protocol TCP -LocalPort 3100 -Action Allow -Profile Private
```

(`-Profile Private`: só em redes marcadas como "Particular".) O endereço é `http://<IP-do-PC>:3100` (`ipconfig` mostra o IPv4).

## Token e dados

```powershell
npm run token:create -- navegador               # imprime o token uma vez; cole em http://localhost:3100/entrar
npm run import -- C:\caminho\backup.json        # importa o backup do app antigo (Dados → backup)
npm run backup                                  # backup na hora
```

## Subir sozinho ao entrar no Windows

Agendador de Tarefas (PowerShell como o seu usuário; ajuste o caminho):

```powershell
$dir = "C:\caminho\Financeiro-Projeto"
$acao = New-ScheduledTaskAction -Execute "npm.cmd" -Argument "run serve" -WorkingDirectory $dir
$gatilho = New-ScheduledTaskTrigger -AtLogOn
Register-ScheduledTask -TaskName "Meu Financeiro" -Action $acao -Trigger $gatilho -Description "Servidor do Meu Financeiro (porta 3100)"
```

Para parar: `Stop-ScheduledTask "Meu Financeiro"`; para remover: `Unregister-ScheduledTask "Meu Financeiro"`. O `FINANCEIRO_DATA_DIR` definido com `setx` vale para a tarefa.

## Restaurar um backup

Com o servidor parado:

```powershell
$D = "C:\meu-financeiro-dados"
Rename-Item "$D\financeiro.db" "financeiro.db.antes-da-restauracao"
Remove-Item "$D\financeiro.db-wal","$D\financeiro.db-shm" -ErrorAction SilentlyContinue
Copy-Item "$D\backups\financeiro-AAAAMMDD-HHMMSS-mmm.db" "$D\financeiro.db"
```

## Testes

`npm test` roda no Windows. Dois testes são pulados lá: o que confere o zip com o comando `unzip` (o Windows não traz) e o de queda de energia com `SIGKILL`. `npm run test:parity` usa `cross-env`, então a variável funciona no PowerShell; defina o caminho do backup assim:

```powershell
$env:FINANCEIRO_REAL_BACKUP = "C:\caminho\backup-final.json"; npm run test:parity
```

## Duas pessoas, dois computadores

Cada computador tem o **seu próprio banco** (é um arquivo local). Para compartilhar a mesma base, um dos dois roda o servidor e o outro acessa pelo navegador em `http://<IP-do-PC>:3100`, ou um app usa a API com um token (`docs/` e README). Não compartilhe o arquivo `.db` por pasta de rede nem por OneDrive.
