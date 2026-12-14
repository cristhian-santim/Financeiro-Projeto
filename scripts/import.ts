import fs from 'node:fs'
import { getDb } from '../src/server/db'
import { importState } from '../src/server/import/importState'

const file = process.argv[2]
if (!file) {
  console.error('uso: npm run import -- <backup.json>')
  process.exit(2)
}
const report = importState(getDb(), JSON.parse(fs.readFileSync(file, 'utf8')))
console.log('importado:', report)
