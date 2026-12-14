#!/usr/bin/env node
// Sobe o Meu Financeiro (faz o build se faltar e inicia o servidor na porta 3100, escutando na LAN).
// Funciona igual em macOS, Linux e Windows: `npm run serve`. (No Mac, o launchd chama scripts/serve.sh.)
// Dados: FINANCEIRO_DATA_DIR; sem ela, no Windows é C:\meu-financeiro-dados (veja docs/windows.md). Nenhum segredo passa por aqui.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
process.env.NODE_ENV = 'production'
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const run = (...args) => {
  // shell: true no Windows, onde .cmd não roda direto desde o Node 20
  const r = spawnSync(npm, args, { stdio: 'inherit', shell: process.platform === 'win32' })
  if (r.status !== 0) process.exit(r.status ?? 1)
}
if (!fs.existsSync(path.join(root, '.next', 'BUILD_ID'))) run('run', 'build')
run('start')
