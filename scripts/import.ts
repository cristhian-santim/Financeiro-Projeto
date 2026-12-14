import fs from 'node:fs'
import { getDb } from '../src/server/db'
import { extractLegacyState } from '../src/server/import/fromLegacyHtml'
import { importState, legacyMigrationsMissing } from '../src/server/import/importState'

const file = process.argv[2]
if (!file) {
  console.error('uso: npm run import -- <backup.json | Meu-Financeiro.html>')
  process.exit(2)
}
// aceita o backup .json ou o próprio Meu-Financeiro.html do app antigo (os dados estão dentro dele)
const text = fs.readFileSync(file, 'utf8')
const backup = /\.html?$/i.test(file) ? extractLegacyState(text) : JSON.parse(text)
const missing = legacyMigrationsMissing(backup)
if (missing.length) {
  console.warn(`AVISO: este backup não passou pelas migrações ${missing.join(', ')} do app antigo. Abra o app antigo, baixe um backup novo (Dados) e importe esse; senão os números podem não bater.`)
}
const report = importState(getDb(), backup)
console.log('importado:', report)
