import path from 'node:path'
import { dataDir, getDb } from '../src/server/db'
import { createToken, revokeToken } from '../src/server/auth'

const [cmd, name] = process.argv.slice(2)
if (!name || !['create', 'revoke'].includes(cmd)) {
  console.error('uso: npm run token:create -- <app> | npm run token:revoke -- <app>')
  process.exit(2)
}
console.error(`Banco: ${path.join(dataDir(), 'financeiro.db')}  (o token só vale para o servidor que usa esta mesma pasta)`)
if (cmd === 'create') {
  console.log(createToken(getDb(), name))
  console.error(`Token do app "${name}" criado. Guarde agora: ele não aparece de novo.`)
} else {
  revokeToken(getDb(), name)
  console.log(`Token do app "${name}" revogado.`)
}
