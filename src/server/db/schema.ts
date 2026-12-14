import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from 'drizzle-orm/sqlite-core'

/** Colunas comuns: `rev` sobe a cada escrita (controle de conflito) e as datas são epoch em ms. */
const meta = {
  rev: integer('rev').notNull().default(1),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}
/** Campos do app antigo que não têm coluna própria ficam em `extra` (JSON), para não perder nada. */
const extra = text('extra')

// Nomes de campo seguem o app antigo (d, s, t, c, v, …). Dinheiro: inteiro em centavos.

export const categories = sqliteTable(
  'categories',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    n: text('n').notNull(),
    t: text('t').notNull(),
    g: text('g').notNull(),
    c: text('c').notNull(),
    position: integer('position').notNull().default(0),
    extra,
    ...meta,
  },
  (t) => [uniqueIndex('categories_n_t').on(t.n, t.t)],
)

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    d: text('d').notNull(),
    s: text('s').notNull().default(''),
    t: text('t').notNull(),
    c: text('c').notNull(),
    v: integer('v').notNull(),
    pe: text('pe'),
    fp: text('fp'),
    it: text('it'),
    hc: text('hc'),
    dv: text('dv'),
    nt: text('nt'),
    h: integer('h'),
    sd: integer('sd'),
    rw: text('rw'),
    ag: text('ag'),
    p: text('p'),
    ps: text('ps'),
    pv: integer('pv'),
    pd: text('pd'),
    extra,
    ...meta,
  },
  (t) => [index('tx_d').on(t.d), index('tx_c').on(t.c), index('tx_ps').on(t.ps), index('tx_rw').on(t.rw)],
)

export const budgets = sqliteTable(
  'budgets',
  { ym: text('ym').notNull(), category: text('category').notNull(), v: integer('v').notNull(), ...meta },
  (t) => [primaryKey({ columns: [t.ym, t.category] })],
)

export const cards = sqliteTable('cards', {
  id: text('id').primaryKey(),
  s: text('s').notNull(),
  v: integer('v').notNull(),
  n: integer('n').notNull(),
  d: text('d').notNull(),
  c: text('c').notNull(),
  m: integer('m'),
  e: text('e'),
  x: text('x'),
  vh: text('vh'),
  extra,
  ...meta,
})

export const devs = sqliteTable('devs', {
  id: text('id').primaryKey(),
  w: text('w').notNull(),
  d: text('d'),
  t: text('t').notNull(),
  v: integer('v').notNull(),
  s: text('s'),
  ps: text('ps'),
  extra,
  ...meta,
})

export const agendaItems = sqliteTable('agenda_items', {
  id: text('id').primaryKey(),
  n: text('n').notNull(),
  t: text('t').notNull(),
  c: text('c').notNull(),
  pe: text('pe'),
  v: integer('v').notNull(),
  day: integer('day'),
  rule: text('rule').notNull(),
  fr: text('fr').notNull(),
  s: text('s'),
  e: text('e'),
  mo: text('mo'),
  np: integer('np'),
  kw: text('kw'),
  rw: text('rw'),
  off: integer('off'),
  position: integer('position').notNull().default(0),
  extra,
  ...meta,
})

/** Status e valor sobrescrito de uma ocorrência da agenda (`key` = "<item>|AAAA-MM"). */
export const agendaOccurrences = sqliteTable('agenda_occurrences', {
  key: text('key').primaryKey(),
  s: text('s'),
  d: text('d'),
  v: integer('v'),
  tx: text('tx'),
  cr: integer('cr'),
  ids: text('ids'),
  valueOverride: integer('value_override'),
  extra,
  ...meta,
})

/** Feriado desligado (`off`) ou extra. */
export const agendaHolidays = sqliteTable(
  'agenda_holidays',
  { d: text('d').notNull(), kind: text('kind').notNull(), n: text('n'), ...meta },
  (t) => [primaryKey({ columns: [t.d, t.kind] })],
)

export const loanAportes = sqliteTable('loan_aportes', {
  id: text('id').primaryKey(),
  d: text('d').notNull(),
  v: integer('v').notNull(),
  s: text('s'),
  extra,
  ...meta,
})

export const loanPayments = sqliteTable('loan_payments', {
  id: text('id').primaryKey(),
  d: text('d').notNull(),
  v: integer('v').notNull(),
  s: text('s'),
  ps: text('ps'),
  extra,
  ...meta,
})

export const receivables = sqliteTable('receivables', {
  id: text('id').primaryKey(),
  w: text('w').notNull(),
  s: text('s'),
  v: integer('v').notNull(),
  c: text('c'),
  k: text('k'),
  m: integer('m'),
  d: text('d'),
  e: text('e'),
  n: integer('n'),
  extra,
  ...meta,
})

/** Chave → JSON: cfg, meta, open, ref, ms, ag.start, ag.par, loan.rate. */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  ...meta,
})

/** Trilha de auditoria. `app` é o nome do token que escreveu (ou "web"). */
export const log = sqliteTable('log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  t: integer('t').notNull(),
  n: text('n').notNull(),
  a: text('a'),
  b: text('b'),
  x: text('x'),
  app: text('app'),
})

export const apiTokens = sqliteTable('api_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  hash: text('hash').notNull().unique(),
  createdAt: integer('created_at').notNull(),
  revokedAt: integer('revoked_at'),
})
