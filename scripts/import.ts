import fs from 'node:fs'
import { getDb } from '../src/server/db'
import { importState, legacyMigrationsMissing } from '../src/server/import/importState'

const file = process.argv[2]
if (!file) {
  console.error('uso: npm run import -- <backup.json>')
  process.exit(2)
}
const backup = JSON.parse(fs.readFileSync(file, 'utf8'))
const missing = legacyMigrationsMissing(backup)
if (missing.length) {
  console.warn(`AVISO: este backup não passou pelas migrações ${missing.join(', ')} do app antigo. Abra o app antigo, baixe um backup novo (Dados) e importe esse; senão os números podem não bater.`)
}
const report = importState(getDb(), backup)
console.log('importado:', report)
