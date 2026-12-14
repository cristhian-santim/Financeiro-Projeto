# Meu Financeiro

App pessoal de finanças: Next.js + SQLite + API REST na LAN. Desenho e plano em `docs/superpowers/`.

- `npm run dev` / `npm run build && npm start` (porta 3100, escuta em 0.0.0.0)
- `npm test`
- `npm run test:parity` — paridade com o app antigo sobre o SEU backup real (veja `docs/cutover.md`)
- Dados reais ficam em `FINANCEIRO_DATA_DIR` (fora do git).

**Windows:** veja `docs/windows.md` (pré-requisitos, pasta de dados fora do OneDrive, firewall, iniciar com o Windows). `npm run serve` sobe o servidor em qualquer sistema.

## Rodar na LAN

```bash
npm run build && npm start          # http://<IP-do-Mac>:3100, escutando em 0.0.0.0
scripts/serve.sh                    # o mesmo, só faz o build se faltar (é o que o launchd chama)
npm run token:create -- <app>       # token de um app (aparece uma vez; guarde no Keychain do app/cliente)
curl -H "Authorization: Bearer <token>" http://<IP-do-Mac>:3100/api/v1/transactions   # sem token: 401
```

Para subir sozinho no login e reiniciar se cair: copie `deploy/com.meufinanceiro.plist` para `~/Library/LaunchAgents/`, troque `CAMINHO_DO_REPO` pelo caminho absoluto deste repositório e rode `launchctl load` (instruções no próprio arquivo). O plist não leva segredo.

## Backup e restauração

- O servidor confere ao subir e a cada hora; se o último backup tem mais de 24 h, faz outro (`VACUUM INTO`, com o servidor escrevendo). Ficam as **14** mais novas em `<pasta de dados>/backups/` (`FINANCEIRO_BACKUP_DIR` e `FINANCEIRO_BACKUP_KEEP` mudam isso; `FINANCEIRO_BACKUP=off` desliga).
- Backup na hora: `npm run backup` (imprime o arquivo criado).
- A cópia do backup fica na mesma máquina: de tempos em tempos leve a pasta `backups/` para outro disco ou nuvem.

**Restaurar** (`restoreBackup`, à mão, com o servidor parado):

```bash
D=~/Documents/meu-financeiro-dados            # ou $FINANCEIRO_DATA_DIR
launchctl unload ~/Library/LaunchAgents/com.meufinanceiro.plist 2>/dev/null   # ou pare o `npm start`
mv "$D/financeiro.db" "$D/financeiro.db.antes-da-restauracao"
rm -f "$D/financeiro.db-wal" "$D/financeiro.db-shm"
cp "$D/backups/financeiro-AAAAMMDD-HHMMSS-mmm.db" "$D/financeiro.db"
sqlite3 "$D/financeiro.db" 'PRAGMA integrity_check;'                           # deve imprimir ok
```

Depois é só subir de novo. Os nomes dos backups usam hora UTC.

## Virada (sair do HTML antigo)

Passo a passo em `docs/cutover.md`: backup final → congelar o HTML → `npm run import` → `npm run test:parity` → tokens → launchd → HTML antigo somente leitura.
