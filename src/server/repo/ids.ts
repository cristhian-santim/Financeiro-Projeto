import { randomBytes } from 'node:crypto'

export const newId = (): string => Date.now().toString(36) + randomBytes(4).toString('hex')
