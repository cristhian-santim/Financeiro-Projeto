#!/bin/zsh
# Sobe o Meu Financeiro (build + servidor na porta 3100, escutando na LAN).
# Uso: scripts/serve.sh            (o launchd chama este script; veja deploy/com.meufinanceiro.plist)
# Dados: $FINANCEIRO_DATA_DIR (padrão ~/Documents/meu-financeiro-dados). Nenhum segredo passa por aqui.
set -euo pipefail
cd "${0:A:h}/.."
export NODE_ENV=production
[[ -d .next ]] || npm run build
exec npm start
