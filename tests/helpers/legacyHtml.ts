/**
 * Um "Meu-Financeiro.html" mínimo, só com o que o extrator usa: o bloco `#seed`, o `#fp` e um script que começa em
 * `const $=s=>document` e termina em `</script></body>`, com `mig2..mig7`. NÃO é o app antigo (que tem dados reais e
 * fica fora do git): serve para testar o encanamento. A conferência com o HTML de verdade está em legacy-html-real.test.ts.
 */
export function fakeLegacyHtml(seed: unknown, extraScript = ''): string {
  return `<!doctype html><html><body>
<script id="seed" type="application/json">${JSON.stringify(seed)}</script>
<script id="fp" type="application/json">{}</script>
<script>const $=s=>document.querySelector(s);let S;const DEFCFG={bkd:7};function defs(){return [{n:'Outros',t:'D',c:'#000',g:'Outros'}]}
function mig2(){if(S.meta.v2)return;S.rb=S.rb||[];S.meta.v2=1}
function mig3(){S.meta.v3=1}function mig4(){S.meta.v4=1}function mig5(){S.meta.v5=1}function mig6(){S.meta.v6=1}function mig7(){S.meta.v7=1}
${extraScript}
load().then(()=>{});</script></body></html>`
}
