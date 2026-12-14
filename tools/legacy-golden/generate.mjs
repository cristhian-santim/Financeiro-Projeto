// Gera os números de referência ("golden") a partir do app antigo.
// Uso: node tools/legacy-golden/generate.mjs <Meu-Financeiro.html> <backup.json> <saida.json>
// O HTML antigo é só lido, nunca modificado.
process.env.TZ = 'America/Sao_Paulo'
import fs from 'node:fs'
import vm from 'node:vm'

const [htmlPath, backupPath, outPath] = process.argv.slice(2)
if (!htmlPath || !backupPath || !outPath) {
  console.error('uso: generate.mjs <html> <backup.json> <saida.json>')
  process.exit(2)
}

const html = fs.readFileSync(htmlPath, 'utf8')
const m = html.match(/<script>\s*(const \$=s=>document[\s\S]*?)<\/script><\/body>/)
if (!m) throw new Error('script do app não encontrado no HTML')
// remove a linha de inicialização (load().then(...)) que mexe no DOM
const code = m[1].replace(/^load\(\)\.then\(.*$/m, '')

const stub = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : stub),
  apply: () => stub,
  construct: () => stub,
  set: () => true,
})

// o app lê os blocos JSON embutidos (#seed, #fp) em algumas migrações
const embedded = {}
for (const id of ['seed', 'fp']) {
  const mm = html.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`))
  if (mm) embedded['#' + id] = { textContent: mm[1] }
}
const documentStub = new Proxy({}, {
  get: (_t, k) => (k === 'querySelector' ? (sel) => embedded[sel] ?? stub : stub),
})

const FROZEN = '2026-12-14T12:00:00'
const ctx = vm.createContext({
  document: documentStub, indexedDB: stub, XLSX: stub, Chart: stub, window: stub, navigator: stub,
  localStorage: stub, matchMedia: stub, Notification: stub, location: stub,
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, scrollTo: () => {},
  addEventListener: () => {}, removeEventListener: () => {}, requestAnimationFrame: () => 0, structuredClone,
  console,
})
vm.runInContext(
  `{const R=Date;globalThis.Date=class extends R{constructor(...a){a.length?super(...a):super('${FROZEN}')}static now(){return new R('${FROZEN}').getTime()}}}`,
  ctx,
)
vm.runInContext(code, ctx)

const backup = fs.readFileSync(backupPath, 'utf8')
globalThis.__backup = backup
ctx.__backup = backup
vm.runInContext(
  `S={open:{},ms:{},ref:{},meta:{},bud:{},cards:[],dev:[],rb:[],...JSON.parse(__backup)};
   S.meta=S.meta||{};S.cfg={...DEFCFG,...(S.cfg||{})};
   S.cats=S.cats||defs();S.tx=S.tx||[];S.log=S.log||[];
   mig2();mig3();mig4();mig5();mig6();mig7();`,
  ctx,
)

const out = vm.runInContext(
  `(()=>{
const c=x=>Math.round(x*100);
const out={today:todayS(),state:JSON.parse(JSON.stringify(S)),holidays:{},totals:{},totalsNet:{},byCategory:{},byCategoryNet:{},occurrences:{},loan:{},receivables:{},payStat:{},balances:{}};
const years=[...new Set(S.tx.map(t=>+t.d.slice(0,4)))].sort();
const sY=Y,sM=M,sN=NET,sP=PF;PF='';
for(let y=2024;y<=2030;y++)out.holidays[y]=hols(y).map(h=>({d:h.d,n:h.n,f:h.f}));
for(const net of [false,true]){
 NET=net;
 const T=net?out.totalsNet:out.totals,B=net?out.byCategoryNet:out.byCategory;
 for(const y of years){
  for(let mm=-1;mm<12;mm++){
   Y=y;M=mm;const a=mm<0?yt():mt(),key=mm<0?String(y):y+'-'+p2(mm+1);
   T[key]={D:c(sm(a,'D')),R:c(sm(a,'R'))};
   const bc={};['D','R'].forEach(t=>byc(a,t).forEach(([n,v])=>{bc[t+'|'+n]=c(v)}));B[key]=bc;
  }
 }
}
NET=false;
if(S.ag){
 for(let i=ymi(S.ag.start);i<=nowI()+12;i++){const ym=ymf(i);out.occurrences[ym]=occM(ym).map(o=>({key:o.key,v:c(o.v),nom:o.nom,ef:o.ef,status:ostat(o),fat:!!o.fat}))}
}
if(S.loan){
 const ds=[todayS()];for(let i=ymi('2025-09');i<=ymi('2027-12');i++)ds.push(ymf(i)+'-01');
 ds.forEach(d=>{const r=loanAt(new Date(d+'T00:00'));out.loan[d]={principal:c(r[0]),balance:c(r[1])}});
}
const ws=[...new Set((S.rb||[]).map(r=>r.w))];
const yms=[];years.forEach(y=>{for(let mm=0;mm<12;mm++)yms.push(y+'-'+p2(mm+1))});
yms.forEach(ym=>{const y=+ym.slice(0,4),mm=+ym.slice(5)-1;
 out.receivables[ym]={planned:c(ws.reduce((s,w)=>s+rbPrev(w,ymi(ym)),0)),received:c(ws.reduce((s,w)=>s+rbRec(w,y,mm),0))};
 const p=payStat(ym);out.payStat[ym]={dp:c(p.dp),dg:c(p.dg),rp:c(p.rp),rg:c(p.rg),late:c(p.late),rlate:c(p.rlate)}});
for(const y of years){Y=y;M=-1;const a=yt(),b0=S.open[y]||0;
 out.balances[y]={atual:c(b0+a.reduce((s,t)=>s+(t.t==='R'?1:-1)*paidAmt(t),0)),previsto:c(b0+sm(a,'R')-sm(a,'D'))}}
const nb=S.tx.length;fill();
out.fill={added:S.tx.slice(nb).map(t=>({d:t.d,s:t.s,t:t.t,c:t.c,v:c(t.v),p:t.p,pe:t.pe,fp:t.fp,ps:t.ps||null})),x:Object.fromEntries(S.cards.map(p=>[p.id,p.x||'']))};
Y=sY;M=sM;NET=sN;PF=sP;
return JSON.stringify(out)})()`,
  ctx,
)
fs.writeFileSync(outPath, JSON.stringify(JSON.parse(out), null, 1) + '\n')
console.log('golden gravado em', outPath)
