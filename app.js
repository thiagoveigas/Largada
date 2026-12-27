{
const P = Plano, $ = s => document.querySelector(s), br = P.br, hoje = () => P.iso(new Date());
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Dentro do Claude o navegador bloqueia a localização; o GPS aparece quando o app roda em endereço próprio.
const GPS = 'geolocation' in navigator && !window.claude?.use && isSecureContext;
const LONGO = ['segunda','terça','quarta','quinta','sexta','sábado','domingo'];
const quando = s => { const d = P.data(s); return `${P.DIAS[P.diaSemana(s)]}, ${d.getDate()}/${d.getMonth()+1}`; };

// ---------- dados: nuvem privada da pessoa, com cópia neste aparelho
const CH = 'largada:v1';
let S = {plano:null, regs:{}, sujo:{}}, ui = {aba:'hoje', sem:null, folha:null, form:null, campos:{}}, nuvem = null, pronto = false, estado = 'buscando', antes = null;
try { const c = JSON.parse(localStorage.getItem(CH)); if (c) S = {plano:null, regs:{}, sujo:{}, ...c}; } catch {}
const guarda = () => { try { localStorage.setItem(CH, JSON.stringify(S)); } catch {} };
const fila = {};
function envia(k) {
  if (!nuvem) return;
  fila[k] = (fila[k] || Promise.resolve()).then(async () => {
    const marca = S.sujo[k]; if (!marca) return;
    const ref = k === 'plano' ? nuvem.plano : nuvem.regs.doc(k.slice(2)), v = k === 'plano' ? S.plano : S.regs[k.slice(2)];
    try { v ? await ref.set(JSON.parse(JSON.stringify(v))) : await ref.delete(); if (S.sujo[k] === marca) { delete S.sujo[k]; guarda(); } estado = 'nuvem'; }
    catch (e) { estado = 'falha'; if (ui.aba === 'mais') desenha(); }
  });
}
const salva = k => { if (k === 'plano') S.em = Date.now(); S.sujo[k] = Date.now() + Math.random(); guarda(); envia(k); };
const poePlano = (p, msg) => { antes = S.plano; p.em = Date.now(); S.plano = p; salva('plano'); desenha(); if (msg) recado(msg, () => { const v = antes; if (v) { v.em = Date.now(); S.plano = v; salva('plano'); desenha(); } }); };
const poeReg = r => { S.regs[r.id] = r; salva('r:' + r.id); };
const tiraReg = id => { const v = S.regs[id]; delete S.regs[id]; salva('r:' + id); desenha(); recado('Registro apagado.', () => { poeReg(v); desenha(); }); };

async function liga() {
  const local = () => { if (!pronto) { pronto = true; if (estado === 'buscando') estado = 'local'; desenha(); } };
  if (!window.claude?.use) return local();
  const relogio = setTimeout(local, 10000);
  try {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]), id = await user?.id();
    if (!db || !id) { clearTimeout(relogio); return local(); }
    const plano = db.doc(`data/users/${id}/plano`), regs = plano.collection('treinos');
    nuvem = {plano, regs};
    const fim = e => { estado = 'falha'; clearTimeout(relogio); local(); desenha(); };
    plano.onSnapshot(s => {
      if (!s.exists && s.metadata.fromCache) return;
      const v = s.exists ? JSON.parse(JSON.stringify(s.data())) : null;
      if (S.sujo.plano && (!v || (S.em || 0) >= (v.em || 0))) { if (!s.metadata.hasPendingWrites) envia('plano'); }
      else if (v || !s.metadata.fromCache) { const mudou = JSON.stringify(v) !== JSON.stringify(S.plano); S.plano = v; delete S.sujo.plano; guarda(); if (pronto && mudou) desenha(); }
      if (!s.metadata.fromCache) { estado = estado === 'falha' ? estado : 'nuvem'; clearTimeout(relogio); if (!pronto) { pronto = true; desenha(); } }
    }, fim);
    let primeira = true;
    regs.onSnapshot(q => {
      if (q.metadata.fromCache && q.empty) return;
      const n = {}; q.docs.forEach(d => { n[d.id] = JSON.parse(JSON.stringify(d.data())); });
      Object.keys(S.sujo).filter(k => k.startsWith('r:')).forEach(k => { const i = k.slice(2); S.regs[i] ? n[i] = S.regs[i] : delete n[i]; });
      const mudou = JSON.stringify(n) !== JSON.stringify(S.regs); S.regs = n; guarda();
      if (primeira && !q.metadata.fromCache) { primeira = false; Object.keys(S.sujo).filter(k => k.startsWith('r:')).forEach(envia); }
      if (pronto && mudou) desenha();
    }, fim);
  } catch { clearTimeout(relogio); estado = 'falha'; local(); }
}

let tr; function recado(t, desf) { const r = $('#recado'); r.innerHTML = `<span>${esc(t)}</span>${desf ? '<button>Desfazer</button>' : ''}`; r.hidden = false; if (desf) r.querySelector('button').onclick = () => { r.hidden = true; desf(); }; clearTimeout(tr); tr = setTimeout(() => r.hidden = true, desf ? 7000 : 3000); }

// ---------- textos dos treinos
const ZONA = {cam:['Caminhar','ritmo confortável'], leve:['Correr leve','dá para conversar em frases inteiras'], limiar:['Ritmo controlado','só dá para falar frases curtas'], vo2:['Forte','esforço de prova de 5 km'], prova:['Ritmo de prova','o ritmo que você quer manter no dia'], forte:['Forte','esforço 8 de 10, sem dar tudo']};
const PORQUE = {
  cc:'Alternar corrida e caminhada deixa o corpo se adaptar ao impacto sem exagerar.', continuo:'Correr sem parar em ritmo bem leve. Se precisar, caminhe um pouco e volte.',
  leve:'A maior parte do treino deve ser leve. É o que constrói resistência e deixa você inteiro para os dias fortes.', solto:'Corrida leve e, no fim, 5 acelerações curtas para soltar a passada. Não é tiro no máximo.',
  longo:'Aumenta sua resistência. A distância nunca passa de 10% acima do seu maior treino recente.', fartlek:'Variação de ritmo por tempo. Um jeito leve de apresentar velocidade ao corpo.',
  ladeira:'Força para as pernas com menos impacto do que correr rápido no plano. Suba forte e desça caminhando.', intervalado:'Repetições no esforço de 5 km para melhorar sua velocidade e seu fôlego.', intervaladoLongo:'Repetições mais longas no esforço de 5 km, para sustentar a velocidade.',
  limiar:'Ensina o corpo a sustentar um ritmo firme por mais tempo. Termine sentindo que faria mais um pouco.', prova:'Você treina exatamente o ritmo do dia da prova.', teste:'Mede sua evolução e recalcula seus ritmos. Aqueça bem e corra os 3 km no melhor ritmo que conseguir manter.', corrida:'Comece um pouco mais lento do que a vontade manda e acelere só na metade final.'};
const rit = z => { const r = P.ritmos(S.plano?.cfg.ref, S.plano?.cfg.prova); return r && r[z === 'forte' ? 'vo2' : z] || null; };
const faixa = r => `${P.tempo(r[0])} a ${P.tempo(r[1])} por km`;
const medida = p => p.km ? (p.km < 1.05 && p.km !== 1 ? `${Math.round(p.km*1000)} m` : `${br(p.km,2)} km`) : p.seg < 60 ? `${p.seg} s` : p.seg % 60 ? P.tempo(p.seg) + ' min' : `${p.seg/60} min`;
const ini = () => S.plano?.cfg.nivel === 'inicio';
const minCor = t => Math.round(t.passos.filter(p => p.z !== 'cam').reduce((a,p) => a + (p.seg||0), 0) / 60);
const resumo = t => ini() ? `${Math.round(t.passos.reduce((a,p) => a+p.seg,0)/60)} min no total` : `${br(t.km)} km`;
const valor = t => ini() ? minCor(t) : t.km;
function agrupa(ps) { // junta repetições iguais: "6 x (400 m forte + 200 m leve)"
  const out = []; let i = 0;
  while (i < ps.length) { const a = ps[i], b = ps[i+1]; let n = 0;
    if (b && !a.q && !b.d) while (ps[i+n*2] && ps[i+n*2+1] && !ps[i+n*2+1].d && ['z','km','seg'].every(k => ps[i+n*2][k] === a[k] && ps[i+n*2+1][k] === b[k])) n++;
    if (n >= 2) { let f = i + n*2; const mais = ps[f] && ['z','km','seg'].every(k => ps[f][k] === a[k]) && !ps[f].d; out.push({n: mais ? n+1 : n, a, b}); i = f + (mais?1:0); } else { out.push({a}); i++; } }
  return out;
}
const linha = (p, n) => { const r = p.z !== 'cam' && rit(p.z); return `<li class="${['cam','leve'].includes(p.z)?'':'f'}"><span>${n ? n + ' vezes: ' : ''}${ZONA[p.z][0]}${p.q ? ' para aquecer' : p.d ? ' para desaquecer' : ''}<em>${r && !p.q && !p.d ? faixa(r) + ', ' : ''}${ZONA[p.z][1]}</em></span><b>${medida(p)}</b></li>`; };
const passosHTML = t => `<ul class="passos">${agrupa(t.passos).map(g => g.n ? linha(g.a, g.n) + `<li><span>Entre elas: ${ZONA[g.b.z][0].toLowerCase()}</span><b>${medida(g.b)}</b></li>` : linha(g.a)).join('')}</ul>`;

// compara o que foi feito com o planejado
function analise(t, r) {
  const o = [];
  if (r.reps?.some(Boolean)) { const p = t.passos.find(p => !['cam','leve'].includes(p.z)), z = rit(p.z), v = r.reps.filter(Boolean);
    if (z && p.km) { const lo = z[0]*p.km*.98, hi = z[1]*p.km*1.02, ok = v.filter(x => x>=lo && x<=hi).length, rap = v.filter(x => x<lo).length;
      o.push(`${ok} de ${v.length} repetições dentro do ritmo pedido (${P.tempo(z[0]*p.km)} a ${P.tempo(z[1]*p.km)} cada).` + (rap > v.length/2 ? ' A maioria saiu rápida demais: segure as primeiras.' : ''));
      if (v.length > 2 && v[v.length-1] > v[0]*1.05) o.push('A última saiu mais de 5% mais lenta que a primeira. Comece mais controlado na próxima.'); }
    else o.push(`${v.length} repetições registradas.`); }
  else if (['leve','longo','solto'].includes(t.tipo) && r.km && r.seg && rit('leve')) { const z = rit('leve'), p = r.seg/r.km;
    o.push(p < z[0]-8 ? `Você correu a ${P.tempo(p)} por km, mais rápido que o leve pedido (${faixa(z)}). Segure um pouco: leve de verdade rende mais.` : p > z[1]+8 ? `Você correu a ${P.tempo(p)} por km, mais lento que a faixa leve. Tudo bem, em dia leve isso não é problema.` : `Ritmo de ${P.tempo(p)} por km, dentro da faixa leve. É isso mesmo.`); }
  if (r.km && t.tipo !== 'avulsa' && !ini() && Math.abs(r.km-t.km) > .3) o.push(`Distância: ${br(r.km)} km de ${br(t.km)} km planejados.`);
  if (r.esforco >= 8 && !t.forte) o.push('Esforço alto para um treino leve. Se repetir, o app vai sugerir aliviar a semana.');
  return o;
}

// ---------- telas
const luzDe = k => .22 + k*.78; // nem o primeiro dia é escuridão total
const barra = (w) => { const s = S.plano.semanas[w], tot = s.treinos.reduce((a,t) => a+valor(t),0); const ids = new Set(s.treinos.map(t => t.id)), i0 = P.soma(S.plano.cfg.inicio, w*7), i1 = P.soma(i0,7);
  let fz = s.treinos.reduce((a,t) => a + (S.regs[t.id] ? (ini() ? valor(t) : S.regs[t.id].km || t.km) : 0), 0);
  if (!ini()) fz += Object.values(S.regs).filter(r => r.tipo === 'avulsa' && r.data >= i0 && r.data < i1).reduce((a,r) => a+(r.km||0), 0);
  return {tot, fz}; };
function grafico(sel) { const b = S.plano.semanas.map((_,w) => barra(w)), mx = Math.max(...b.map(x => Math.max(x.tot,x.fz))), un = ini() ? 'min' : 'km';
  return `<div class="barras" role="group" aria-label="Semanas do plano">${b.map((x,w) => `<button id="sem${w}" data-a="sem" data-v="${w}" aria-pressed="${w===sel}" aria-label="Semana ${w+1}: ${br(x.fz)} de ${br(x.tot)} ${un}"><i style="height:${Math.round(Math.max(x.tot,x.fz)/mx*126)}px"><u style="height:${Math.min(100,x.fz/Math.max(x.tot,x.fz)*100)}%"></u></i><span>${w+1}</span></button>`).join('')}</div>`; }
const itemTreino = (w, t) => { const d = P.dataTreino(S.plano,w,t), h = hoje(), r = S.regs[t.id];
  return `<button class="treino" id="t-${esc(t.id)}" data-a="treino" data-v="${esc(t.id)}"><span class="num">${P.DIAS[t.dia]}<br>${P.data(d).getDate()}/${P.data(d).getMonth()+1}</span><span><b>${esc(t.titulo)}</b><span class="fraco">${resumo(t)}</span></span>${r ? '<span class="selo ok">Feito</span>' : d === h ? '<span class="selo agora">Hoje</span>' : d < h ? '<span class="selo">Não feito</span>' : ''}</button>`; };
const avisoHTML = alerta => P.avisos(S.plano, S.regs, hoje()).map((a,i) => ({a,i})).filter(x => (x.a.tom === 'alerta') === alerta).slice(0,2).map(({a,i}) => `<section class="aviso ${a.tom}"><h3>${esc(a.titulo)}</h3><p>${esc(a.texto)}</p><div class="fila">${a.acao ? `<button class="pri" id="av${i}" data-a="aceita" data-v="${esc(a.id)}">${esc(a.acao.nome)}</button>` : ''}<button id="ig${i}" data-a="ignora" data-v="${esc(a.id)}">${a.acao ? 'Manter como está' : 'Entendi'}</button></div></section>`).join('');

function telaHoje() {
  const pl = S.plano, w = P.semanaDe(pl, hoje()), N = pl.semanas.length, todos = pl.semanas.flatMap((s,i) => s.treinos.map(t => ({w:i,t,d:P.dataTreino(pl,i,t)}))), feitos = todos.filter(x => S.regs[x.t.id]).length, pc = feitos/todos.length*100;
  const fim = w >= N, dodia = todos.find(x => x.d === hoje()), prox = todos.find(x => x.d >= hoje() && !S.regs[x.t.id]), x = dodia && !S.regs[dodia.t.id] ? dodia : prox;
  const ehHoje = x && x.d === hoje(), nv = Object.keys(P.NIVEIS), seg = nv[nv.indexOf(pl.cfg.nivel)+1];
  const abertura = `<div class="rolo"><div class="fila entre"><b>${w < 0 ? 'Começa ' + quando(pl.cfg.inicio) : fim ? 'Chegada' : `Semana ${w+1} de ${N}`}</b><span>${feitos} de ${todos.length} treinos</span></div><i><u style="width:${pc}%"></u></i></div>`;
  return `<section class="filme">${Cena(luzDe(fim ? 1 : pc/100), {pose:ini() && w < 4 ? 'anda' : 'corre', y:42, x:215})}<div class="faixa pilha">${avisoHTML(true)}
  ${x ? `<p>${ehHoje ? 'Treino de hoje' : (dodia ? 'Hoje já foi. Próximo: ' : 'Hoje é descanso. Próximo: ') + quando(x.d)}</p><h1>${esc(x.t.titulo)}</h1><p>${resumo(x.t)}. ${PORQUE[x.t.tipo]||''}</p>${pl.cfg.data >= hoje() ? `<p><b>${P.difDias(hoje(),pl.cfg.data) === 0 ? 'Hoje é o dia da prova' : P.difDias(hoje(),pl.cfg.data) === 1 ? 'Falta 1 dia para a prova' : `Faltam ${P.difDias(hoje(),pl.cfg.data)} dias para a prova`}</b></p>` : ''}<div class="acoes3"><button class="pri" id="hj1" data-a="crono" data-v="${esc(x.t.id)}">Começar treino</button><button id="hj2" data-a="registrar" data-v="${esc(x.t.id)}">Registrar</button><button id="hj3" data-a="treino" data-v="${esc(x.t.id)}">Ver passos</button></div>`
  : `<h1>Plano concluído</h1><p>Você registrou ${feitos} de ${todos.length} treinos.${seg ? ` O próximo passo é o nível ${P.NIVEIS[seg].nome}.` : ''}</p><button class="pri" id="hj4" data-a="novo" data-v="${seg||pl.cfg.nivel}">${seg ? 'Montar plano ' + P.NIVEIS[seg].nome : 'Montar novo plano'}</button>`}${abertura}</div></section>
  <div class="faixa pilha">${avisoHTML(false)}${w >= 0 && !fim ? `<div class="fila entre"><h2>Esta semana</h2><span class="fraco">${esc(pl.semanas[w].foco)}</span></div><div>${pl.semanas[w].treinos.map(t => itemTreino(w,t)).join('')}</div>` : w < 0 ? `<h2>Primeira semana</h2><div>${pl.semanas[0].treinos.map(t => itemTreino(0,t)).join('')}</div>` : ''}${GPS ? '<button id="livre" data-a="livre">Corrida livre com GPS</button>' : ''}<button id="avulsa" data-a="registrar" data-v="">Registrar corrida fora do plano</button></div>`;
}
function telaPlano() {
  const pl = S.plano, N = pl.semanas.length, atual = Math.max(0, Math.min(N-1, P.semanaDe(pl,hoje()))), w = Math.min(N-1, ui.sem ?? atual), s = pl.semanas[w], b = barra(w), un = ini() ? 'min correndo' : 'km';
  const forte = s.treinos.reduce((a,t) => a+(t.kmForte||0),0), pf = Math.round(forte/b.tot*100), i0 = P.soma(pl.cfg.inicio,w*7);
  return `<section class="faixacena">${Cena(luzDe(w/Math.max(1,N-1)), {x:260})}<div class="faixa"><h1>${pl.cfg.nivel === 'inicio' ? '30 minutos sem parar' : pl.cfg.prova.length > 1 && pl.cfg.prova !== '10' ? (pl.cfg.prova === '42' ? 'Maratona' : 'Meia maratona') : pl.cfg.prova + ' km'}</h1></div></section><div class="faixa pilha"><p class="fraco">${N} semanas, ${pl.cfg.dias.length} dias por semana. Toque em uma semana. A parte clara é o que você já fez.</p>${grafico(w)}
  <div class="passa"><button id="sant" data-a="sem" data-v="${w-1}" aria-label="Semana anterior" ${w ? '' : 'disabled'}>‹</button><div><h2>Semana ${w+1}${w===atual && P.semanaDe(pl,hoje()) === w ? ', atual' : ''}</h2><b>${br(b.tot)} ${un}</b></div><button id="sprox" data-a="sem" data-v="${w+1}" aria-label="Próxima semana" ${w < N-1 ? '' : 'disabled'}>›</button></div><p><span class="fraco">${quando(i0)} a ${quando(P.soma(i0,6))}.</span> ${esc(s.foco)}.</p>
  ${!ini() && !s.prova ? `<div class="oito" role="img" aria-label="${100-pf}% leve e ${pf}% forte"><span style="flex:${100-pf}">${100-pf}% leve</span>${pf ? `<span style="flex:${pf}">${pf}% forte</span>` : ''}</div>` : ''}
  <div>${s.treinos.map(t => itemTreino(w,t)).join('')}</div>
  ${pl.mudancas.length ? `<details open><summary>O que mudou no plano e por quê</summary><ul>${pl.mudancas.slice(0,10).map(m => `<li>${quando(m.em)}: ${esc(m.texto)}</li>`).join('')}</ul></details>` : ''}</div>`;
}
function telaEvolucao() {
  const pl = S.plano, c = pl.cfg, rs = Object.values(S.regs).sort((a,b) => a.data > b.data ? -1 : 1), km = rs.reduce((a,r) => a+(r.km||0),0), maior = Math.max(0,...rs.map(r => r.km||0)), nv = Object.keys(P.NIVEIS);
  const feitosT = pl.semanas.flatMap(s => s.treinos).filter(t => S.regs[t.id]), minF = ini() ? feitosT.reduce((a,t) => a+minCor(t),0) : 0, semP = ini() ? Math.max(0,...feitosT.flatMap(t => t.passos.filter(p => p.z === 'leve').map(p => p.seg/60))) : 0;
  const passados = pl.semanas.flatMap((s,i) => s.treinos.filter(t => P.dataTreino(pl,i,t) < hoje())), fz = passados.filter(t => S.regs[t.id]).length;
  return `<section class="faixacena">${Cena(luzDe(fz/Math.max(1,pl.semanas.reduce((a,s) => a+s.treinos.length,0))), {x:270})}<div class="faixa"><h1>${!rs.length ? 'Sua evolução' : ini() && !km ? `${minF} min correndo` : `${br(km)} km registrados`}</h1></div></section><section class="faixa" style="padding-bottom:0"><div class="tres"><div><div class="num">${rs.length}</div>${rs.length === 1 ? 'corrida' : 'corridas'}</div><div><div class="num">${ini() && !km ? (semP ? semP+' min' : '–') : maior ? br(maior)+' km' : '–'}</div>${ini() && !km ? 'sem parar' : 'maior corrida'}</div><div><div class="num">${passados.length ? Math.round(fz/passados.length*100)+'%' : '–'}</div>do plano em dia</div></div></section>
  <div class="faixa pilha"><h2>Seu tempo estimado hoje</h2>${c.ref ? `<div class="tres">${[['5 km',5],['10 km',10],['Meia',21.1],...(c.prova === '42' ? [['Maratona',42.2]] : [])].map(([n,k]) => { const a = P.riegel(c.ref,k), z = c.ref0 ? P.riegel(c.ref0,k)-a : 0; return `<div><div class="num">${P.tempo(a)}</div>${n}${Math.abs(z) >= 1 ? `<br><b>${z>0?'':'+'}${z>0?'-':''}${P.tempo(Math.abs(z))}</b> <span class="fraco pq">desde o início</span>` : ''}</div>`; }).join('')}</div><p class="fraco pq">Estimativa a partir de ${br(c.ref.km)} km em ${P.tempo(c.ref.seg)}. Só vale para distâncias que você já treinou.</p><button class="txt" id="refb" data-a="folha" data-v="ref">Atualizar com um resultado novo</button>` : `<p>${ini() ? 'No nível Início o foco é tempo correndo, não velocidade. As estimativas aparecem a partir do nível Base.' : 'Informe um tempo de 3 km ou mais para o app calcular seus ritmos.'}</p>${ini() ? '' : '<button id="refb" data-a="folha" data-v="ref">Informar meu tempo</button>'}`}
  <h2>${ini() ? 'Minutos correndo' : 'Km'} por semana</h2>${grafico(-1)}<p class="fraco pq">A parte clara é o que você já fez.</p>
  <h2>Do início à performance</h2><ol class="escada">${nv.map((k,i) => `<li class="${k===c.nivel?'aqui':''}"><span class="num">${i+1}</span><span><b>${P.NIVEIS[k].nome}${k===c.nivel?', você está aqui':''}</b><br><span class="fraco">${P.NIVEIS[k].ate}</span></span></li>`).join('')}</ol>
  <h2>Registros</h2>${rs.length ? `<div>${rs.slice(0,60).map(r => `<button class="treino" id="r-${esc(r.id)}" data-a="registrar" data-v="${esc(r.id)}"><span class="num">${P.data(r.data).getDate()}/${P.data(r.data).getMonth()+1}</span><span><b>${esc(r.titulo)}</b><span class="fraco">${[r.km && br(r.km,2)+' km', r.seg && P.tempo(r.seg), r.km && r.seg && P.tempo(r.seg/r.km)+' por km'].filter(Boolean).join(', ') || 'sem tempo nem distância'}</span></span><span class="selo">Esforço ${r.esforco}</span></button>`).join('')}</div>` : '<p class="fraco">Nenhum treino registrado ainda.</p>'}</div>`;
}
const FONTES = [['NHS, Couch to 5K','Sessões do nível Início, sem alteração nos tempos','https://www.nhs.uk/better-health/get-active/get-running-with-couch-to-5k/couch-to-5k-running-plan'],['Frandsen e colegas, 2025, 5.200 corredores','Limite de 10% acima da maior corrida dos últimos 30 dias','https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110'],['Stöggl e Sperlich, 2015','Maior parte do treino leve e no máximo dois dias fortes por semana','https://pmc.ncbi.nlm.nih.gov/articles/PMC4621419/'],['Bosquet e colegas, 2007','Duas semanas finais com menos volume e a mesma intensidade','https://pubmed.ncbi.nlm.nih.gov/17762369/'],['Hal Higdon, 10 km intermediário','Alternar 400 m com ritmo controlado e o teste na semana 4','https://www.halhigdon.com/training-programs/10k-training/intermediate-10k/'],['Vickers e Vertosick, 2016','Estimativa de tempo pela fórmula de Riegel, confiável até a meia','https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509'],['Hal Higdon, maratona intermediário 2','Longão de até 32 km e treinos em ritmo de prova','https://www.halhigdon.com/training-programs/marathon-training/intermediate-2-marathon/'],['Smyth e Lawlor, 2021','Três semanas de redução antes da maratona','https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8506252/'],['PAR-Q, versão do CEPE-USP','Perguntas de saúde antes de começar','https://cepe.usp.br/wp-content/uploads/PARQ-site-CEPE-1.pdf']];
function telaMais() {
  const c = S.plano.cfg, onde = {nuvem:'Seus treinos ficam salvos na sua conta e só você vê.', local:'Seus treinos estão salvos só neste aparelho.', falha:'Não consegui salvar na sua conta agora. Os treinos estão guardados neste aparelho e serão enviados na próxima vez que você abrir.', buscando:'Conectando à sua conta…'}[estado];
  return `<div class="faixa pilha"><h1>Ajustes</h1><p class="${estado==='falha'?'erro':'fraco'}">${onde}</p>
  <div><button class="treino" id="m1" data-a="novo" data-v="${c.nivel}"><span class="num">Plano</span><span><b>Trocar nível, prova ou dias</b><span class="fraco">${P.NIVEIS[c.nivel].nome}, ${c.dias.map(d => P.DIAS[d]).join(', ')}, longão no ${P.DIAS[c.longo]}</span></span></button>
  ${ini() ? '' : `<button class="treino" id="m2" data-a="folha" data-v="ref"><span class="num">Ritmo</span><span><b>Meu tempo de referência</b><span class="fraco">${c.ref ? `${br(c.ref.km)} km em ${P.tempo(c.ref.seg)}` : 'Não informado: o plano usa esforço'}</span></span></button>`}</div>
  <details><summary>De onde vêm os treinos</summary><ul>${FONTES.map(f => `<li><a href="${f[2]}">${f[0]}</a>: ${f[1]}.</li>`).join('')}</ul></details>
  <details><summary>O que é escolha nossa, não da ciência</summary><ul><li>Dividir em quatro níveis e a distância mínima para entrar em cada um.</li><li>Aliviar uma semana a cada quatro e o tamanho desse alívio.</li><li>As distâncias máximas do longão e as faixas de ritmo leve e controlado.</li><li>Exigir 16 km de longão e 30 km por semana para entrar no plano de maratona.</li><li>A estimativa de maratona, mais lenta que a fórmula de Riegel porque ela costuma errar para menos nessa distância. No dia da prova, a maratona passa dos 10% acima do maior longão, como em todo plano comum.</li><li>As regras que sugerem aliviar ou repetir uma semana.</li><li>O limite de 10% vem de um estudo observacional: reduz a chance, não garante que você não se machuque.</li></ul></details>
  <details><summary>Saúde</summary><p>O app não substitui médico nem treinador. Dor no peito, tontura ou falta de ar fora do normal: pare e procure atendimento.</p></details>
  <button class="txt perigo" id="m9" data-a="folha" data-v="apagar">Apagar plano e registros</button></div>`;
}

// ---------- montar plano
const formNovo = n => { const c = S.plano?.cfg, d = P.NIVEIS[n]?.dias[0] || 3; return {nivel:n||null, prova:n ? (P.NIVEIS[n].provas.includes(c?.prova) ? c.prova : P.NIVEIS[n].provas.includes('10') ? '10' : P.NIVEIS[n].provas[0]) : null, dias:c && c.dias.length >= d && c.dias.length <= P.NIVEIS[n].dias[1] ? c.dias : {3:[1,3,6],4:[1,3,4,6]}[d], longo:c ? c.longo : 6, maior:'', kmSemana:'', refKm:'5', refTempo:'', data:c?.data > hoje() ? c.data : '', inicio:P.diaSemana(hoje()) ? 'seg' : 'hoje', saude:false}; };
function telaNovo() {
  const f = ui.form, n = f?.nivel, N = n && P.NIVEIS[n];
  const LZ = {inicio:[.12,'anda'], base:[.42], evolucao:[.72], performance:[1]};
  return `${S.plano ? `<section class="faixa pilha"><div class="fila entre"><h1>Novo plano</h1><button id="nv0" data-a="cancela">Voltar</button></div><p>Escolha a cena que parece com você hoje.</p></section>` : `<section class="filme">${Cena(.62, {y:42, x:215})}<div class="faixa pilha"><h1 style="font-size:clamp(64px,22vw,130px);line-height:1">Largada</h1><p>Do primeiro minuto correndo ao seu melhor tempo. Escolha a cena que parece com você hoje.</p></div></section>`}
  <div class="quadros">${Object.entries(P.NIVEIS).map(([k,v],i) => `<button id="nv-${k}" data-a="nivel" data-v="${k}" aria-pressed="${k===n}">${Cena(LZ[k][0], {pose:LZ[k][1] || 'corre', x:[250,270,285,300][i]})}<span><h2>${v.nome}</h2>${v.de}<br><b>${v.ate}</b></span></button>`).join('')}</div>
  ${!n ? '' : `<form class="faixa pilha" id="form" novalidate style="max-width:640px;margin:auto"><h2 id="fh" tabindex="-1">Seu plano ${N.nome}</h2>
  ${N.provas.length > 1 ? `<fieldset><legend>Distância que você quer treinar</legend><div class="chips">${N.provas.map(p => `<button type="button" id="pv${p}" data-a="f-prova" data-v="${p}" aria-pressed="${p===f.prova}">${{'21':'Meia','42':'Maratona'}[p]||p+' km'}</button>`).join('')}</div></fieldset>` : ''}
  <fieldset><legend>Dias para treinar <span class="dica">(${N.dias[0]===N.dias[1] ? N.dias[0] : N.dias.join(' a ')} dias${n==='inicio' ? ', com descanso entre eles' : ''})</span></legend><div class="chips sete">${P.DIAS.map((d,i) => `<button type="button" id="dd${i}" data-a="f-dia" data-v="${i}" aria-pressed="${f.dias.includes(i)}">${d}</button>`).join('')}</div></fieldset>
  ${n==='inicio' ? '' : `<fieldset><legend>Dia do treino mais longo</legend><div class="chips">${f.dias.map(i => `<button type="button" id="dl${i}" data-a="f-longo" data-v="${i}" aria-pressed="${f.longo===i}">${P.DIAS[i]}</button>`).join('')}</div></fieldset>
  <div class="duas"><label for="maior">Maior corrida nos últimos 30 dias, em km<input id="maior" data-k="maior" inputmode="decimal" value="${esc(f.maior)}" placeholder="ex.: ${n==='base'?5:n==='evolucao'?9:14}"></label><label for="kms">Total por semana hoje, em km<input id="kms" data-k="kmSemana" inputmode="decimal" value="${esc(f.kmSemana)}" placeholder="ex.: ${n==='base'?12:n==='evolucao'?22:40}"></label></div>
  <div class="duas"><label for="rk">Resultado recente<select id="rk" data-k="refKm">${[['3','3 km'],['5','5 km'],['10','10 km'],['21.1','Meia maratona'],['42.2','Maratona']].map(o => `<option value="${o[0]}" ${o[0]===f.refKm?'selected':''}>${o[1]}</option>`).join('')}</select></label><label for="rt">Seu tempo (opcional)<input id="rt" data-k="refTempo" inputmode="text" autocomplete="off" value="${esc(f.refTempo)}" placeholder="ex.: 28:30"></label></div><p class="dica">Seus ritmos saem desse tempo. Sem ele, o plano usa sensação de esforço e o primeiro teste preenche. Use 1:05:00 para mais de uma hora.</p>
  <label for="dprova">Data da prova (opcional)<input id="dprova" type="date" data-k="data" min="${hoje()}" value="${esc(f.data)}"><small>Com a data marcada, o app calcula em que dia o plano começa.</small></label>`}
  <fieldset id="fcomeca" ${f.data ? "hidden" : ""}><legend>Começar</legend><div class="chips">${[['hoje','Hoje'],['seg','Na próxima segunda']].map(o => `<button type="button" id="in${o[0]}" data-a="f-inicio" data-v="${o[0]}" aria-pressed="${f.inicio===o[0]}">${o[1]}</button>`).join('')}</div></fieldset>
  <div class="aviso"><h3>Antes de começar</h3><p>Fale com um médico antes se você tem problema de coração, sente dor no peito, tem tontura ou desmaios, toma remédio para pressão ou coração, ou tem problema em osso ou articulação que possa piorar.</p><label class="lin" for="sd"><input type="checkbox" id="sd" data-k="saude" ${f.saude?'checked':''}>Li, e nada disso se aplica ou já tenho liberação médica</label></div>
  <p class="erro" id="ferro" role="alert"></p><div id="fdica"></div><button class="pri larga" id="criar">${S.plano ? 'Trocar pelo novo plano' : 'Criar meu plano'}</button>${S.plano ? '<p class="dica">O plano atual sai do lugar. Seus registros continuam guardados.</p>' : ''}</form>`}`;
}
const num = v => { const x = parseFloat(String(v).replace(',','.')); return isFinite(x) ? x : 0; };
function erroEm(t, campo, geral) { // mostra o erro junto do campo que precisa mudar
  document.querySelectorAll('.erro.junto').forEach(x => x.remove()); document.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
  const c = campo && document.getElementById(campo); if (!c) { $(geral).textContent = t; $(geral).scrollIntoView({block:'center'}); return; }
  $(geral).textContent = ''; const p = document.createElement('p'); p.className = 'erro junto'; p.setAttribute('role','alert'); p.id = campo + '-e'; p.textContent = t;
  c.setAttribute('aria-invalid','true'); c.setAttribute('aria-describedby',p.id); (c.closest('.duas,.tres,fieldset,.lin') || c.closest('label')).after(p); c.focus({preventScroll:true}); c.scrollIntoView({block:'center'});
}
function criar() {
  const f = ui.form, N = P.NIVEIS[f.nivel], e = (t, campo) => { erroEm(t, campo, '#ferro'); }, d = [...f.dias].sort();
  const maior = num(f.maior), kms = num(f.kmSemana), seg = f.refTempo ? P.lerTempo(f.refTempo) : 0, km = num(f.refKm);
  if (d.length < N.dias[0] || d.length > N.dias[1]) return e(`Escolha ${N.dias[0]===N.dias[1] ? N.dias[0] : N.dias.join(' a ')} dias.`, 'dd0');
  if (f.nivel === 'inicio' && d.some((x,i) => (d[(i+1)%3]-x+7)%7 < 2)) return e('No nível Início, deixe pelo menos um dia de descanso entre os treinos.', 'dd0');
  if (f.nivel !== 'inicio') {
    if (!maior || !kms) return e('Informe a maior corrida e o total por semana. Pode ser aproximado.', maior ? 'kms' : 'maior');
    if (maior < N.minLongo) return e(`Para o nível ${N.nome}, o ideal é já correr ${N.minLongo} km de uma vez. Com ${br(maior)} km, escolha o nível ${maior < 3 ? 'Início' : maior < 8 ? 'Base' : 'Evolução'}.`, 'maior');
    if (f.nivel === 'performance' && kms < 30) return e('O nível Performance pede pelo menos 30 km por semana. Com menos que isso, o nível Evolução é mais seguro.', 'kms');
    if (maior > 60 || kms > 250) return e('Confira os números: parecem altos demais.', 'maior');
    if (kms < maior) return e('O total por semana precisa ser igual ou maior que a sua maior corrida.', 'kms');
    if (f.refTempo && (!seg || seg/km < 150 || seg/km > 900)) return e('Confira o tempo. Use minutos e segundos, como 28:30.', 'rt');
  }
  if (f.prova === '42') {
    if (maior < 16 || kms < 30) return e('Para a maratona, comece já correndo 16 km de uma vez e 30 km por semana. Antes disso, um plano de meia prepara você melhor.', maior < 16 ? 'maior' : 'kms');
    if (d.length < 4) return e('A maratona pede pelo menos 4 dias por semana.', 'dd0');
  }
  if (!f.saude) return e('Confirme o aviso de saúde para continuar.', 'sd');
  const h = hoje(), inicio = f.inicio === 'hoje' ? h : P.soma(h, 7-P.diaSemana(h)), ref = seg ? {km, seg, ts:Date.now()} : null;
  const dp = f.nivel !== 'inicio' && f.data;
  if (dp && dp <= hoje()) return e('A data da prova precisa ser no futuro.', 'dprova');
  const cfg = {pid:Date.now().toString(36), nivel:f.nivel, prova:f.prova, dias:d, longo:d.includes(f.longo) ? f.longo : d[d.length-1], inicio, maior, kmSemana:kms, ref, ref0:ref};
  if (dp) { cfg.data = dp; const x = P.encaixa(cfg, hoje()); if (x.primeira) return e(`Não dá tempo de treinar com segurança: do seu ponto atual, essa distância pede ${x.minimo} semanas. A primeira data possível é ${quando(x.primeira)}/${x.primeira.slice(0,4)}. Escolha outra prova ou uma distância menor.`, 'dprova'); Object.assign(cfg, x); }
  ui = {aba:'plano', sem:0, folha:null, form:null, campos:{}}; poePlano(P.gerar(cfg)); scrollTo(0,0);
  if (cfg.inicio > hoje()) recado(`Plano pronto. Começa ${quando(cfg.inicio)}.`);
}

// ---------- folhas
const topo = t => `<div class="fila entre topo"><h2 id="ft">${esc(t)}</h2><button id="fx" data-a="fecha">Fechar</button></div>`;
const FOLHAS = {
  treino(id) { const {w,t} = P.acha(S.plano,id) || {}; if (!t) return ''; const r = S.regs[id], d = P.dataTreino(S.plano,w,t);
    return topo(t.titulo) + `<p class="fraco">${quando(d)}, ${resumo(t)}</p><p>${PORQUE[t.tipo]||''}</p>${r ? `<div class="faixacena">${Cena(luzDe(w/Math.max(1,S.plano.semanas.length-1)), {x:260})}<div style="padding-inline:16px"><h1>Treino feito</h1></div></div><div class="aviso"><h3>Como foi</h3><p>${[r.km && br(r.km,2)+' km', r.seg && P.tempo(r.seg), 'esforço '+r.esforco+' de 10'].filter(Boolean).join(', ')}</p>${analise(t,r).map(x => `<p>${esc(x)}</p>`).join('')}${r.nota ? `<p class="fraco">${esc(r.nota)}</p>` : ''}</div>` : ''}${passosHTML(t)}
    <div class="fila">${r ? '' : `<button class="pri" id="ft1" data-a="crono" data-v="${esc(id)}">Começar treino</button>`}<button id="ft2" data-a="registrar" data-v="${esc(id)}">${r ? 'Editar registro' : 'Registrar'}</button>${r || (t.tipo === 'corrida' && S.plano.cfg.data) ? '' : `<button id="ft3" data-a="mover" data-v="${esc(id)}">Mudar de dia</button>`}</div>`; },
  mover(id) { const {w,t} = P.acha(S.plano,id) || {}; if (!t) return ''; const s = S.plano.semanas[w], ch = ui.campos;
    const alvo = ch.dia ?? t.dia, forte = x => x.forte || x.tipo === 'longo', cols = forte(t) && alvo !== t.dia ? s.treinos.filter(x => x !== t && forte(x) && x.dia !== alvo && [1,6].includes((x.dia-alvo+7)%7)) : [], ocup = s.treinos.find(x => x !== t && x.dia === alvo);
    return topo('Mudar de dia') + `<p>${esc(t.titulo)}</p><div class="chips sete">${P.DIAS.map((d,i) => `<button id="mv${i}" data-a="mv-dia" data-v="${i}" aria-pressed="${i===alvo}" ${s.treinos.some(x => x.dia===i && S.regs[x.id]) ? 'disabled' : ''}>${d}</button>`).join('')}</div>
    <p class="dica">${alvo === t.dia ? 'Escolha o novo dia.' : ocup ? `Troca de lugar com: ${esc(ocup.titulo)}.` : 'Esse dia está livre.'}${cols.length ? ` Atenção: fica colado em outro treino puxado (${esc(cols[0].titulo)}). O ideal é um dia leve entre eles.` : ''}</p>
    <label class="lin" for="todas"><input type="checkbox" id="todas" data-c="todas" ${ch.todas?'checked':''}>Fazer a mesma troca em todas as próximas semanas</label><button class="pri larga" id="mvok" data-a="mv-ok" data-v="${esc(id)}" ${alvo===t.dia?'disabled':''}>Mudar para ${LONGO[alvo]}</button>`; },
  registrar(id) {
    const a = id && P.acha(S.plano,id), t = a?.t, r = S.regs[id], c = ui.campos;
    if (c._id !== id) { const dt = a ? P.dataTreino(S.plano,a.w,t) : hoje(); Object.assign(ui.campos = {}, {_id:id, data:r?.data || (dt < hoje() && a ? dt : hoje()), km:r ? (r.km ? br(r.km,2) : '') : t && !ini() ? br(t.km,1) : '', tempo:r?.seg ? P.tempo(r.seg) : '', teste:r?.segRef && t?.tipo === 'teste' ? P.tempo(r.segRef) : '', esf:r?.esforco || null, dor:r?.dor || 0, nota:r?.nota || '', reps:(r?.reps||[]).map(x => x ? P.tempo(x) : ''), ...(ui.pre || {})}); ui.pre = null; }
    const v = ui.campos, fp = t ? t.passos.filter(p => p.km && !['cam','leve'].includes(p.z)) : [], comReps = fp.length > 1 && !['teste','corrida'].includes(t.tipo), z = comReps && rit(fp[0].z);
    return topo(r ? 'Editar registro' : 'Registrar treino') + `<p class="fraco">${esc(t?.titulo || r?.titulo || 'Corrida fora do plano')}</p><form id="freg" class="pilha" novalidate>
    <div class="duas"><label for="g-km">Distância, em km<input id="g-km" data-c="km" inputmode="decimal" value="${esc(v.km)}" placeholder="${ini() ? 'opcional' : ''}"></label><label for="g-tempo">Tempo total<input id="g-tempo" data-c="tempo" autocomplete="off" value="${esc(v.tempo)}" placeholder="ex.: 32:10"></label></div>
    ${t?.tipo === 'teste' ? `<label for="g-teste">Tempo só dos 3 km do teste<input id="g-teste" data-c="teste" autocomplete="off" value="${esc(v.teste)}" placeholder="ex.: 15:40"></label>` : ''}
    <fieldset><legend>Esforço, de 1 (muito leve) a 10 (máximo)</legend><div class="chips cinco">${[1,2,3,4,5,6,7,8,9,10].map(i => `<button type="button" id="e${i}" data-a="g-esf" data-v="${i}" aria-pressed="${v.esf===i}">${i}</button>`).join('')}</div></fieldset>
    <fieldset><legend>Sentiu dor?</legend><div class="chips">${['Não','Um incômodo','Dor forte'].map((n,i) => `<button type="button" id="dr${i}" data-a="g-dor" data-v="${i}" aria-pressed="${v.dor===i}">${n}</button>`).join('')}</div></fieldset>
    ${comReps ? `<details id="greps" ${v.reps.some(Boolean)?'open':''}><summary>Tempo de cada repetição (opcional)</summary><p class="dica">${medida(fp[0])}${z ? `, alvo ${P.tempo(z[0]*fp[0].km)} a ${P.tempo(z[1]*fp[0].km)}` : ''}</p><div class="tres">${fp.map((_,i) => `<label for="g-r${i}" class="pq">${i+1}ª<input id="g-r${i}" data-rep="${i}" autocomplete="off" value="${esc(v.reps[i]||'')}" placeholder="m:ss"></label>`).join('')}</div></details>` : ''}
    <label for="g-data">Data<input id="g-data" type="date" data-c="data" value="${esc(v.data)}" max="${hoje()}"></label><label for="g-nota">Anotação (opcional)<textarea id="g-nota" data-c="nota" rows="2" maxlength="500">${esc(v.nota)}</textarea></label>
    <p class="erro" id="gerro" role="alert"></p><div class="fixo"><button class="pri larga" id="gok">Salvar treino</button></div>${r ? `<button type="button" class="txt perigo" id="gdel" data-a="apaga-reg" data-v="${esc(id)}">Apagar registro</button>` : ''}</form>`; },
  ref() { const c = S.plano.cfg.ref, v = ui.campos; if (!v._ref) ui.campos = {_ref:1, rkm:c ? String(c.km) : '5', rt:c ? P.tempo(c.seg) : ''}; const k = ui.campos;
    return topo('Meu tempo de referência') + `<p>Use um resultado recente em que você correu forte do começo ao fim. Todos os ritmos do plano mudam junto.</p><form id="fref" class="pilha" novalidate><div class="duas"><label for="q-km">Distância<select id="q-km" data-c="rkm">${[['3','3 km'],['5','5 km'],['10','10 km'],['21.1','Meia maratona'],['42.2','Maratona'],...(['3','5','10','21.1','42.2'].includes(k.rkm) ? [] : [[k.rkm, br(num(k.rkm),2)+' km']])].map(o => `<option value="${o[0]}" ${o[0]===k.rkm?'selected':''}>${o[1]}</option>`).join('')}</select></label><label for="q-t">Tempo<input id="q-t" data-c="rt" autocomplete="off" value="${esc(k.rt)}" placeholder="ex.: 28:30"></label></div><p class="erro" id="qerro" role="alert"></p><button class="pri larga" id="qok">Atualizar ritmos</button></form>`; },
  apagar() { return topo('Apagar tudo?') + `<p>O plano e ${Object.keys(S.regs).length === 1 ? '1 registro' : Object.keys(S.regs).length + ' registros'} serão apagados de vez. Isso não pode ser desfeito.</p><div class="fila"><button id="ap1" class="risco" data-a="apaga-tudo">Apagar tudo</button><button id="ap2" data-a="fecha">Manter</button></div>`; }
};
function desenhaFolha() { const d = $('#folha'); const h = ui.folha && (S.plano || ui.folha.n === 'registrar') ? FOLHAS[ui.folha.n](ui.folha.a) : ''; if (!h) { ui.folha = null; if (d.open) d.close(); return; } const y = d.scrollTop; d.innerHTML = `<div class="pilha">${h}</div>`; if (!d.open) { d.showModal(); d.scrollTop = 0; } else d.scrollTop = y; }
const abre = (n, a) => { ui.campos = {}; ui.folha = {n, a}; const d = $('#folha'); if (d.open) d.close(); ui.folha = {n, a}; desenhaFolha(); };
const fecha = () => { ui.folha = null; ui.campos = {}; const d = $('#folha'); if (d.open) d.close(); };
$('#folha').addEventListener('cancel', () => { ui.folha = null; ui.campos = {}; });
$('#folha').addEventListener('click', e => { if (e.target === e.currentTarget) fecha(); });

function salvaReg(id) {
  const v = ui.campos, e = (t, campo) => erroEm(t, campo, '#gerro'), a = id && P.acha(S.plano,id), t = a?.t, r0 = S.regs[id];
  const km = v.km ? num(v.km) : 0, seg = v.tempo ? P.lerTempo(v.tempo) : 0, st = v.teste ? P.lerTempo(v.teste) : 0, reps = (v.reps||[]).map(x => x ? P.lerTempo(x) : 0);
  if (v.km && (km <= 0 || km > 200)) return e('Confira a distância.', 'g-km');
  if ((v.tempo && !seg) || (v.teste && !st) || (v.reps||[]).some((x,i) => x && !reps[i])) return e('Confira os tempos. Use minutos e segundos, como 32:10.', v.tempo && !seg ? 'g-tempo' : v.teste && !st ? 'g-teste' : 'g-r' + v.reps.findIndex((x,i) => x && !reps[i]));
  if (km && seg && (seg/km < 150 || seg/km > 1500)) return e('Distância e tempo não combinam. Confira os dois.', 'g-tempo');
  if (st && (st < 420 || st > 2700)) return e('Confira o tempo dos 3 km.', 'g-teste');
  if (!t && !r0 && !km) return e('Informe a distância.', 'g-km');
  if (!v.data || v.data > hoje()) return e('Escolha uma data até hoje.', 'g-data');
  if (!v.esf) return e('Marque o esforço de 1 a 10. É com ele que o plano se ajusta.', 'e1');
  const nid = id || 'av-' + Date.now().toString(36), r = {id:nid, data:v.data, tipo:t?.tipo || r0?.tipo || 'avulsa', titulo:t?.titulo || r0?.titulo || 'Corrida fora do plano', km:km ? Math.round(km*100)/100 : 0, seg, esforco:v.esf, dor:v.dor, nota:v.nota.trim(), reps, salvo:Date.now()};
  if (r.tipo === 'teste' && st) Object.assign(r, {kmRef:3, segRef:st});
  if (r.tipo === 'corrida' && km >= 3 && seg) Object.assign(r, {kmRef:r.km, segRef:seg});
  poeReg(r); fecha(); desenha(); if (t) abre('treino', id); recado('Treino salvo.');
}

// ---------- cronômetro guiado (usa a hora do relógio, então continua certo se a tela apagar)
let C = null, tique = null, som = null, trava = null; const CC = 'largada:crono';
try { C = JSON.parse(localStorage.getItem(CC)); } catch {}
const gC = () => { try { C ? localStorage.setItem(CC, JSON.stringify(C)) : localStorage.removeItem(CC); } catch {} };
function bipe(f, n = 1) { if (!som) return; for (let i=0;i<n;i++) { const o = som.createOscillator(), g = som.createGain(), t = som.currentTime + i*.25; o.frequency.value = f; g.gain.setValueAtTime(.4,t); g.gain.exponentialRampToValueAtTime(.001,t+.2); o.connect(g).connect(som.destination); o.start(t); o.stop(t+.2); } try { navigator.vibrate?.(n > 1 ? [200,100,200] : 80); } catch {} }
const novoC = (id, titulo, passos) => ({id, titulo, passos, i:0, t0:Date.now(), pausa:null, voltas:[], d:0, kms:[], gps:false, falhou:false});
function comeca(id) { const a = P.acha(S.plano,id); if (!a) return; fecha(); if (C?.id !== id) C = novoC(id, a.t.titulo, a.t.passos); gC(); liga2(); }
function livre() { if (!C) C = novoC('', 'Corrida livre', [{z:'leve', livre:1}]); gC(); liga2(); }
const acende = () => navigator.wakeLock?.request('screen').then(t => trava = t, () => {});
function liga2() { try { som = som || new (window.AudioContext || window.webkitAudioContext)(); som.resume(); } catch {} acende(); perg = false; const d = $('#crono'); if (!d.open) d.showModal(); clearInterval(tique); vigia(); desenhaC(true); tique = setInterval(() => desenhaC(), 250); }
const agora = () => C.pausa || Date.now();
function avanca(seg) { C.voltas.push(Math.round(seg)); (C.kms = C.kms || []).push(C.d || 0); C.d = 0; C.i++; }

// GPS: soma a distância entre pontos confiáveis. Nenhuma posição é guardada, só os km.
let olho = null, pt = null, ant = null, ruins = 0, janela = [], vel = [];
const metros = (a, b) => { const R = Math.PI/180, x = (b.lon-a.lon)*R*Math.cos((a.lat+b.lat)/2*R), y = (b.lat-a.lat)*R; return Math.hypot(x,y)*6371000; };
function ponto(g) {
  if (!C) return; const n = {lat:g.coords.latitude, lon:g.coords.longitude, t:g.timestamp || Date.now(), e:g.coords.accuracy};
  if (n.e > 30) return; const antesG = C.gps; C.gps = true; C.falhou = false; if (!antesG) desenhaC(true);
  if (C.pausa) { pt = null; janela = []; vel = []; return; }
  const v = g.coords.speed; if (typeof v === 'number' && v >= 0 && v <= 8) { vel.push({t:n.t, v}); vel = vel.filter(x => n.t - x.t < 2000); }
  if (!pt) { pt = ant = n; return; }
  if (metros(ant, n) > 8*(n.t-ant.t)/1000 + 2*n.e) { if (++ruins >= 4) { pt = ant = n; ruins = 0; } return; } // salto do sinal
  ruins = 0; ant = n;
  const m = metros(pt, n), dt = (n.t-pt.t)/1000; if (dt <= 0) return;
  if (m < Math.max(10, n.e)) return; // tremor parado
  if (dt > 20) C.buraco = true; // tela apagou: conta em linha reta e avisa no registro
  C.d = (C.d || 0) + m/1000; pt = n; janela.push({t:n.t, m, dt}); janela = janela.filter(x => n.t - x.t < 30000); gC(); desenhaC();
}
function vigia() { if (!GPS || olho !== null) return; pt = null; janela = []; vel = []; olho = navigator.geolocation.watchPosition(ponto, () => { if (C && !C.gps) { C.falhou = true; desenhaC(true); } }, {enableHighAccuracy:true, maximumAge:0, timeout:20000}); }
const soltaGPS = () => { if (olho !== null) navigator.geolocation.clearWatch(olho); olho = null; };
const kmTot = () => (C.kms || []).reduce((a,b) => a+b, 0) + (C.d || 0);
function ritmoAgora() { const v = janela.filter(x => Date.now()-x.t < 30000), m = v.reduce((a,x) => a+x.m, 0), t = v.reduce((a,x) => a+x.dt, 0); return m > 25 ? P.tempo(t/m*1000) : '–:––'; }
// pace dos últimos 2 s: usa a velocidade medida pelo próprio GPS, bem mais estável que a diferença entre duas posições. Arredonda de 5 em 5 s
function ritmo2s() { const u = vel[vel.length-1]; if (!u || Date.now()-u.t > 4000) return '–:––'; const m = vel.reduce((a,x) => a+x.v, 0)/vel.length; return m < .7 ? '–:––' : P.tempo(Math.round(1000/m/5)*5); }
const falta = p => p.km-C.d < 1 ? Math.max(0,Math.round((p.km-C.d)*100)*10)+' m' : br(p.km-C.d,2)+' km';
const gpsTxt = p => !C.gps ? '' : `<span class="agora2"><b class="num">${ritmo2s()}</b>pace agora, por km</span><span><b class="num">${ritmoAgora()}</b>últimos 30 s</span><span><b class="num">${br(kmTot(),2)}</b>km no total</span>${p.km ? `<span class="agora2">Faltam ${falta(p)}</span>` : ''}`;

let ultimo = -1, perg = false;
function desenhaC(forca) {
  if (!C) return; const i0 = C.i;
  while (!C.pausa && C.passos[C.i]?.seg && agora()-C.t0 >= C.passos[C.i].seg*1000) { const s = C.passos[C.i].seg; avanca(s); C.t0 += s*1000; }
  if (!C.pausa && C.gps && C.passos[C.i]?.km && C.d >= C.passos[C.i].km) { const sobra = C.d-C.passos[C.i].km; C.d = C.passos[C.i].km; avanca((agora()-C.t0)/1000); C.d = sobra; C.t0 = Date.now(); }
  if (C.i !== i0) { gC(); perg = false; bipe(C.passos[C.i] && C.passos[C.i].z !== 'cam' ? 1040 : 620, 2); }
  if (C.i >= C.passos.length) return termina();
  const p = C.passos[C.i], n = C.passos[C.i+1], dec = (agora()-C.t0)/1000, m = p.seg ? Math.max(0, Math.ceil(p.seg-dec)) : Math.floor(dec), d = $('#crono'), r = !p.livre && p.z !== 'cam' && rit(p.z);
  if (p.seg && m <= 3 && m > 0 && m !== ultimo && !C.pausa) bipe(500); ultimo = m;
  if (!forca && C.i === i0 && d.dataset.i === String(C.i)) { $('#cn').textContent = P.tempo(m); $('#cg').innerHTML = gpsTxt(p); return; }
  d.dataset.i = C.i; d.className = p.z === 'cam' || (p.z === 'leve' && C.passos.some(x => !['cam','leve'].includes(x.z))) ? '' : 'corre'; d.classList.toggle('temgps', !!C.gps);
  const dicaC = GPS ? (C.falhou ? 'Sem sinal ou permissão de GPS. Toque em Próxima etapa ao completar.' : C.gps ? 'Deixe a tela ligada: com ela apagada o GPS para.' : 'Procurando o GPS…') : p.km ? 'Aqui o app não mede distância. Toque em Próxima etapa ao completar.' : 'Deixe a tela ligada para ouvir os avisos.';
  d.innerHTML = `<div><div class="fila entre" style="flex-wrap:nowrap"><span>${esc(C.titulo)}</span>${p.livre ? '' : `<span>Etapa ${C.i+1} de ${C.passos.length}</span>`}</div><div style="display:grid;align-content:center;gap:8px;text-align:center"><h1>${p.livre ? 'Correndo' : ZONA[p.z][0]}${p.km ? ' ' + medida(p) : ''}</h1><div><div class="num" id="cn">${P.tempo(m)}</div>${C.gps ? `<span style="font-size:15px">${p.seg ? 'tempo que falta' : 'tempo'}</span>` : ''}</div><div id="cg">${gpsTxt(p)}</div><p>${p.livre ? '' : r ? faixa(r) : ZONA[p.z][1]}</p>${p.livre ? '' : `<p>${n ? 'Depois: ' + ZONA[n.z][0].toLowerCase() + ', ' + medida(n) : 'Última etapa'}</p>`}</div><div class="pilha">${perg
    ? `<h2 style="text-align:center">Encerrar o treino?</h2><button id="c3">Salvar o que já fiz</button><div class="acoes"><button id="c5">Voltar ao treino</button><button id="c4">Descartar</button></div>`
    : `<div class="acoes"><button id="c1">${C.pausa ? 'Continuar' : 'Pausar'}</button>${p.livre ? '' : `<button id="c2">${n ? 'Próxima etapa' : 'Terminar'}</button>`}<button id="c6" ${p.livre ? '' : 'style="grid-column:1/-1"'}>Encerrar</button></div>`}<p style="font-size:14px;text-align:center">${dicaC}</p></div></div>`;
  const em = (id, f) => { const b = document.getElementById(id); if (b) b.onclick = f; };
  em('c1', () => { if (C.pausa) { C.t0 += Date.now()-C.pausa; C.pausa = null; } else C.pausa = Date.now(); pt = null; gC(); desenhaC(true); });
  em('c2', () => { avanca((agora()-C.t0)/1000); C.t0 = Date.now(); if (C.pausa) C.pausa = C.t0; gC(); bipe(800); C.i >= C.passos.length ? termina() : desenhaC(true); });
  em('c6', () => { perg = true; desenhaC(true); $('#c5').focus(); }); em('c5', () => { perg = false; desenhaC(true); });
  em('c3', () => { avanca((agora()-C.t0)/1000); termina(); }); em('c4', fimC);
}
function fimC() { clearInterval(tique); soltaGPS(); C = null; gC(); trava?.release?.().catch(() => {}); trava = null; const d = $('#crono'); delete d.dataset.i; if (d.open) d.close(); }
function termina() { const c = C, km = kmTot(); bipe(1040,3); fimC(); const tot = c.voltas.reduce((a,b) => a+b,0), t = c.id && P.acha(S.plano,c.id)?.t; if (c.id && !t) return;
  const cheio = c.voltas.length >= c.passos.length, reps = [], pre = {tempo:tot ? P.tempo(tot) : ''}; c.passos.forEach((p,i) => { if (p.km && !['cam','leve'].includes(p.z)) reps.push(c.voltas[i] ? P.tempo(c.voltas[i]) : ''); });
  if (t?.tipo === 'teste') pre.teste = reps[0] || ''; else if (reps.length > 1) pre.reps = reps; if (c.gps && km > .05) { pre.km = br(km,2); if (c.buraco) pre.nota = 'GPS parou em parte do treino: confira a distância.'; } else if (!cheio && !ini()) pre.km = '';
  ui.campos = {}; ui.pre = pre; abre('registrar', c.id); }
$('#crono').addEventListener('cancel', e => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (!document.hidden && C) { desenhaC(); acende(); } });

// ---------- desenho e eventos
const IC = {"hoje": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"M12 7v5l3 2\"/>", "plano": "<path d=\"M5 20v-7M12 20V5M19 20v-10\"/>", "evolucao": "<path d=\"M4 17l6-6 4 4 6-8M15 7h5v5\"/>", "mais": "<path d=\"M4 8h10M18 8h2M4 16h2M10 16h10\"/><circle cx=\"16\" cy=\"8\" r=\"2\"/><circle cx=\"8\" cy=\"16\" r=\"2\"/>"};
const ABAS = {hoje:['Hoje',telaHoje], plano:['Plano',telaPlano], evolucao:['Evolução',telaEvolucao], mais:['Ajustes',telaMais]};
let quadroAtual = null;
function desenha() {
  if (!pronto && !S.plano) return;
  const foco = document.activeElement?.id, novo = !S.plano || ui.form;
  $('#tela').innerHTML = novo ? telaNovo() : ABAS[ui.aba][1]();
  $('#nav').hidden = !!novo; $('#nav').innerHTML = Object.entries(ABAS).map(([k,v]) => `<button id="ab-${k}" data-a="aba" data-v="${k}" ${k===ui.aba?'aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>${v[0]}</button>`).join('');
  const quadro = novo ? 'novo' : ui.aba; if (quadro !== quadroAtual) { quadroAtual = quadro; const t = $('#tela'); t.className = ''; void t.offsetWidth; t.className = 'abre troca'; } else $('#tela').className = '';
  if (ui.folha && !$('#folha').contains(document.activeElement)) desenhaFolha();
  if (foco && !$('#folha').open) document.getElementById(foco)?.focus({preventScroll:true});
}
const vai = (k) => { ui.aba = k; ui.sem = null; desenha(); scrollTo(0,0); try { history.replaceState(null,'','#'+k); } catch {} };
const redF = id => { const ab = $('#greps')?.open; desenhaFolha(); if (ab) $('#greps').open = true; document.getElementById(id)?.focus({preventScroll:true}); };
const A = {
  aba:vai, treino:id => abre('treino',id), registrar:id => abre('registrar',id), mover:id => abre('mover',id), folha:n => abre(n), fecha, crono:comeca, livre,
  sem:v => { ui.sem = +v; if (ui.aba !== 'plano') { ui.aba = 'plano'; } desenha(); },
  nivel:k => { ui.form = {...formNovo(k), saude:ui.form?.saude || false}; desenha(); $('#fh').focus({preventScroll:true}); $('#fh').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth', block:'start'}); },
  novo:k => { ui.form = formNovo(k); desenha(); scrollTo(0,0); }, cancela:() => { ui.form = null; desenha(); scrollTo(0,0); },
  'f-prova':v => { ui.form.prova = v; desenha(); }, 'f-inicio':v => { ui.form.inicio = v; desenha(); }, 'f-longo':v => { ui.form.longo = +v; desenha(); },
  'f-dia':v => { const f = ui.form, d = +v; f.dias = f.dias.includes(d) ? f.dias.filter(x => x!==d) : [...f.dias,d].sort(); if (!f.dias.includes(f.longo)) f.longo = f.dias[f.dias.length-1]; desenha(); },
  'mv-dia':v => { ui.campos.dia = +v; redF('mv'+v); }, 'mv-ok':id => { const {dia,todas} = ui.campos; fecha(); poePlano(P.mover(S.plano,id,dia,!!todas,hoje(),S.regs), 'Treino mudado de dia.'); },
  'g-esf':v => { ui.campos.esf = +v; redF('e'+v); }, 'g-dor':v => { ui.campos.dor = +v; redF('dr'+v); }, 'apaga-reg':id => { fecha(); tiraReg(id); },
  aceita:id => { const a = P.avisos(S.plano,S.regs,hoje()).find(a => a.id === id); if (!a) return; const n = a.acao.faz(S.plano); n.ignorados.push(id); poePlano(n, 'Plano ajustado.'); },
  ignora:id => { const n = JSON.parse(JSON.stringify(S.plano)); n.ignorados.push(id); poePlano(n); },
  'apaga-tudo':() => { fecha(); const ids = Object.keys(S.regs); S.plano = null; S.regs = {}; salva('plano'); ids.forEach(i => salva('r:'+i)); ui.aba = 'hoje'; desenha(); scrollTo(0,0); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a](b.dataset.v); });
document.addEventListener('input', e => { const t = e.target, v = t.type === 'checkbox' ? t.checked : t.value; if (t.dataset.k) { ui.form[t.dataset.k] = v; if (t.dataset.k === 'data') $('#fcomeca').hidden = !!v; } else if (t.dataset.c) ui.campos[t.dataset.c] = v; else if (t.dataset.rep) ui.campos.reps[+t.dataset.rep] = v; });
document.addEventListener('submit', e => { e.preventDefault(); const id = e.target.id; if (id === 'form') criar(); else if (id === 'freg') salvaReg(ui.folha.a);
  else if (id === 'fref') { const km = num(ui.campos.rkm), seg = P.lerTempo(ui.campos.rt); if (!seg || seg/km < 150 || seg/km > 900) { $('#qerro').textContent = 'Confira o tempo. Use minutos e segundos, como 28:30.'; return; } fecha(); poePlano(P.mudar(S.plano,hoje(),`Ritmos recalculados por ${br(km)} km em ${P.tempo(seg)}, a seu pedido.`, n => { n.cfg.ref = {km,seg,ts:Date.now()}; n.cfg.ref0 = n.cfg.ref0 || n.cfg.ref; }), 'Ritmos atualizados.'); } });
const doHash = () => { const h = location.hash.slice(1); if (ABAS[h] && h !== ui.aba) { ui.aba = h; desenha(); } };
addEventListener('hashchange', doHash);
let dia = hoje(); setInterval(() => { if (dia !== hoje()) { dia = hoje(); desenha(); } }, 60000);

const parte = d => { if (d?.ui) ui = {...ui, ...d.ui}; else doHash(); desenha(); if (ui.folha && S.plano) desenhaFolha(); if (C && S.plano && (!C.id || P.acha(S.plano,C.id))) liga2(); liga(); };
window.claude?.hot?.snapshot?.(() => ({ui}));
window.claude?.hot?.ready ? window.claude.hot.ready(parte) : parte(window.claude?.hot?.data ?? {});
}
