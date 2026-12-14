// Gera tests/fixtures/synthetic-backup.json: dados INVENTADOS (nada real) no formato do backup do app antigo.
import fs from 'node:fs'

const cats = [
  ['Salário V', 'R'], ['Renda Extra', 'R'], ['Alimentação', 'D'], ['Moradia', 'D'], ['Assinaturas', 'D'],
  ['Empréstimo', 'D'], ['Cartão', 'D'], ['Internet', 'D'], ['Outros', 'D'],
].map(([n, t], i) => ({ n, t, g: n, c: ['#0e8a62', '#d9583a', '#2f6fb5', '#d29a1f', '#7a4fb0', '#1f9aa8', '#b5527a', '#6b8e23', '#8a5a3c'][i] }))

const tx = []
let id = 0
const add = (d, s, t, c, v, extra = {}) => tx.push({ id: 't' + ++id, d, s, t, c, v, pe: 'Casa', fp: '', ...extra })
for (let m = 1; m <= 12; m++) {
  const mm = String(m).padStart(2, '0')
  add(`2026-${mm}-05`, 'Salário (dia 5)', 'R', 'Salário V', 5000.1, { pe: 'Vitória' })
  add(`2026-${mm}-10`, 'Mercado', 'D', 'Alimentação', Math.round((300 + m * 17.33) * 100) / 100)
  add(`2026-${mm}-12`, 'Internet', 'D', 'Internet', 119.9)
}
add('2025-11-20', 'Freela', 'R', 'Renda Extra', 0.1)
add('2025-12-20', 'Freela 2', 'R', 'Renda Extra', 0.2)
add('2026-02-20', 'Glauco', 'R', 'Renda Extra', 250, { rw: 'Glauco' })
add('2026-02-20', 'Fellipe', 'R', 'Renda Extra', 35, { rw: 'Fellipe' })
add('2026-03-15', 'Aluguel', 'D', 'Moradia', 1500, { ps: 'part', pv: 600.55 })
add('2026-04-15', 'Aluguel', 'D', 'Moradia', 1500, { ps: 'pend' })
add('2026-05-15', 'Aluguel cancelado', 'D', 'Moradia', 1500, { ps: 'cancel' })
add('2026-12-30', 'Seguro', 'D', 'Outros', 33.33, { ps: 'pend' })
add('2026-06-02', 'Detalhe da compra', 'D', 'Outros', 99.99, { h: 1 })
add('2026-07-02', 'Assinatura', 'D', 'Assinaturas', 55.9, { p: 'c1' })

const state = {
  cats, tx,
  bud: { '2026-01': { Alimentação: 1200, Moradia: 1500 } },
  cards: [
    { id: 'c1', s: 'Netflix', v: 55.9, n: 12, d: '2026-03-10', c: 'Assinaturas', m: true, x: '' },
    { id: 'c2', s: 'Geladeira', v: 333.33, n: 10, d: '2026-01-15', c: 'Cartão', m: false, x: '' },
    { id: 'c3', s: 'Glauco', v: 250, n: 12, d: '2026-02-10', c: 'Empréstimo', m: false, x: '' },
  ],
  dev: [
    { id: 'd1', w: 'Bulhões', d: '2026-02-01', t: 'e', v: 1000, s: 'Empréstimo' },
    { id: 'd2', w: 'Bulhões', d: '2026-03-01', t: 'p', v: 250.5, s: 'Recebi' },
  ],
  open: { 2026: 1000.5 },
  ms: {},
  ref: { '2026-01': [100, 200] },
  meta: { v2: 1, v3: 1, v4: 1, v5: 1, v6: 1, v7: 1 },
  cfg: {},
  log: [],
  loan: {
    rate: 0.5,
    aportes: [
      { id: 'a1', d: '2025-09-30', v: 27413, s: 'Aporte inicial' },
      { id: 'a2', d: '2026-03-01', v: 4349.08, s: 'Aporte' },
    ],
    pag: [
      { id: 'p1', d: '2026-06-10', v: 1000.01, s: 'Pagamento' },
      { id: 'p2', d: '2026-12-20', v: 500, s: 'Pendente', ps: 'pend' },
    ],
  },
  rb: [
    { id: 'r1', w: 'Glauco', s: 'Glauco 12x no cartão', v: 250, c: 'c3', k: 'Empréstimo' },
    { id: 'r2', w: 'Fellipe', s: 'Streamings', v: 35, m: true, d: '2026-08-01', k: 'Assinaturas' },
  ],
  ag: {
    start: '2026-01',
    items: [
      { id: 'g1', n: 'Salário', t: 'R', c: 'Salário V', pe: 'Vitória', v: 5000.1, day: 5, rule: 'prev', fr: 'm', s: '2026-01', kw: 'sal', rw: '' },
      { id: 'g2', n: 'Aluguel', t: 'P', c: 'Moradia', pe: 'Casa', v: 1500, day: 31, rule: 'next', fr: 'm', s: '2026-01', kw: 'aluguel', rw: '' },
      { id: 'g3', n: 'IPTU', t: 'P', c: 'Moradia', pe: 'Casa', v: 400, day: 10, rule: 'keep', fr: 'a', mo: '02', s: '2026-02', kw: 'iptu', rw: '' },
      { id: 'g4', n: 'Parcelado', t: 'P', c: 'Outros', pe: 'Casa', v: 99.99, day: 29, rule: 'next', fr: 'p', np: 3, s: '2026-04', kw: 'parcel', rw: '' },
      { id: 'g5', n: 'Avulso', t: 'P', c: 'Outros', pe: 'Casa', v: 70.7, day: 15, rule: 'prev', fr: 'u', s: '2026-12', kw: 'avulso', rw: '' },
    ],
    st: { 'g2|2026-02': { s: 'cancel' }, 'g2|2026-03': { s: 'part', v: 100.1 } },
    v: { 'g1|2026-03': 5100.55 },
    hol: { off: {}, extra: [{ d: '2026-06-12', n: 'Feriado extra' }] },
    par: { close: 15, due: 31 },
  },
}
fs.writeFileSync('tests/fixtures/synthetic-backup.json', JSON.stringify(state, null, 1) + '\n')
console.log('ok', tx.length, 'lançamentos')
