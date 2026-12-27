// Motor dos planos: gera semanas e treinos, calcula ritmos e sugere ajustes. Sem acesso à tela.
const Plano = (() => {
  const DIAS = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
  const NIVEIS = {
    inicio: {nome:'Início', de:'Nunca corri ou parei há muito tempo', ate:'Correr 30 minutos sem parar', provas:['5'], dias:[3,3]},
    base: {nome:'Base', de:'Já corro 30 minutos ou perto disso', ate:'Completar 10 km', provas:['10'], dias:[3,4], minLongo:3},
    evolucao: {nome:'Evolução', de:'Já completo 8 a 10 km', ate:'Baixar tempo, chegar à meia ou à maratona', provas:['5','10','21','42'], dias:[3,5], minLongo:8},
    performance: {nome:'Performance', de:'Corro 30 km ou mais por semana', ate:'Buscar seu melhor tempo', provas:['5','10','21','42'], dias:[4,6], minLongo:12}
  };
  const PROVA = {'5':5,'10':10,'21':21.1,'42':42.2};
  const nomeProva = p => p === '42' ? 'maratona' : p === '21' ? 'meia maratona' : p + ' km';
  const ALVO = {base:{'10':9.5}, evolucao:{'5':10,'10':14,'21':19.5,'42':30}, performance:{'5':13,'10':16,'21':21,'42':32}};
  const BASTA = {'5':5,'10':9.1,'21':19.2,'42':28}; // longão mínimo para chegar à prova com segurança razoável
  const PADRAO5K = {inicio:450, base:420, evolucao:345, performance:285}; // s/km, só para estimar km de blocos por tempo
  const NUNCA_CAMINHA = 9 * 60;

  // ---- datas locais
  const iso = d => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
  const data = s => { const [a,m,d] = s.split('-').map(Number); return new Date(a, m-1, d, 12); };
  const soma = (s, n) => { const d = data(s); d.setDate(d.getDate() + n); return iso(d); };
  const difDias = (a, b) => Math.round((data(b) - data(a)) / 864e5);
  const diaSemana = s => (data(s).getDay() + 6) % 7;

  // ---- ritmos (s/km) a partir de um resultado {km, seg}
  // Até a meia, Riegel (1,06). Acima dela o expoente sobe para 1,15, porque Riegel é otimista demais na maratona.
  const curva = km => Math.pow(Math.min(km, 21.1), 1.06) * Math.pow(Math.max(km, 21.1) / 21.1, 1.15);
  const riegel = (ref, km) => ref.seg * curva(km) / curva(ref.km);
  function ritmos(ref, prova) {
    if (!ref || !ref.km || !ref.seg) return null;
    const p = km => riegel(ref, km) / km, p10 = p(10);
    const kmHora = 10 * Math.pow(3600 / riegel(ref, 10), 1 / 1.06), lim = 3600 / kmHora;
    const faixa = (x, m) => [x - m, x + m];
    return { leve:[p10*1.17, p10*1.32], limiar:faixa(lim,5), vo2:faixa(p(5),5), prova:faixa(p(PROVA[prova] || 10),4) };
  }

  const piso = (x) => x < 5 ? Math.floor(x * 10 + 1e-6) / 10 : Math.floor(x * 2 + 1e-6) / 2;
  const meio = x => Math.round(x * 2) / 2;

  // ---- blocos de treino. z: cam (caminhar), leve, limiar, vo2, prova, forte (por esforço)
  const bl = (z, o) => ({z, ...o});
  const kmDe = (st, p5) => st.reduce((t, s) => t + (s.km || s.seg / (s.z === 'cam' ? NUNCA_CAMINHA*1.1 : s.z === 'leve' ? p5 * 1.27 : p5)), 0);
  const kmForte = (st, p5) => kmDe(st.filter(s => !['cam','leve'].includes(s.z)), p5);

  function repeticoes(z, km, seg, n, rec) {
    const r = [];
    for (let i = 0; i < n; i++) { r.push(bl(z, km ? {km} : {seg})); if (i < n-1) r.push(bl(rec.z || 'leve', rec.km ? {km:rec.km} : {seg:rec.seg})); }
    return r;
  }

  // v = número da semana: faz o formato do treino mudar de uma semana para a outra
  function qualidade(tipo, verba, teto, p5, prova, v = 0) {
    const limite = teto * 1.1, virg = x => String(x).replace('.', ',');
    let aq = teto < 5 ? 1 : teto < 8 ? 1.5 : 2, des = teto < 5 ? .5 : 1, titulo, n, d, faz;
    const escolhe = ops => ops[v % ops.length];
    if (tipo === 'fartlek') { d = escolhe([60,120,90]); n = Math.max(3, Math.min(12, Math.round(verba * p5 / d))); titulo = () => `Fartlek ${n} x ${d % 60 ? '1 min 30 s' : d/60 + ' min'}`; faz = () => repeticoes('forte', 0, d, n, {seg:d === 60 ? 90 : 120}); }
    else if (tipo === 'ladeira') { d = escolhe([45,30,60]); n = Math.max(4, Math.min(12, Math.round(verba * p5 / d))); titulo = () => `Ladeiras ${n} x ${d} s`; faz = () => repeticoes('forte', 0, d, n, {seg:d*2+15, z:'cam'}); }
    else if (tipo === 'intervalado' || tipo === 'intervaladoLongo') {
      const cabe = (tipo === 'intervalado' ? [.4,.8,.6] : [1,.6,.8]).filter(x => verba / x >= 2.85);
      d = cabe.length ? escolhe(cabe) : .4; n = Math.max(3, Math.min(12, Math.floor(verba / d + .15)));
      titulo = () => `Intervalado ${n} x ${d*1000} m`; faz = () => repeticoes('vo2', d, 0, n, {km:d/2});
    } else { // limiar ou ritmo de prova: blocos contínuos
      const z = tipo === 'prova' ? 'prova' : 'limiar', total = Math.max(1.5, Math.min(meio(verba), 10));
      const b = escolhe(total >= 5 ? [3,2,4] : total >= 3 ? [2,3,1] : total >= 2 ? [1,2] : [1]);
      n = b; d = Math.max(1, Math.floor(total / b * 2) / 2);
      titulo = () => (z === 'prova' ? 'Ritmo de prova ' : 'Ritmo controlado ') + (n > 1 ? `${n} x ` : '') + virg(d) + ' km'; faz = () => repeticoes(z, d, 0, n, {km:.5});
    }
    const monta = () => [bl('leve',{km:aq,q:1}), ...faz(), bl('leve',{km:des,d:1})];
    while (n > (tipo === 'limiar' || tipo === 'prova' ? 1 : 3) && kmDe(monta(),p5) > limite) n--;
    while (kmDe(monta(),p5) > limite && aq > .6) { aq = Math.round((aq-.25)*100)/100; des = Math.max(.5, des-.25); }
    return {tipo, titulo:titulo(), forte:true, passos:monta()};
  }

  const leve = (km, tiros) => ({tipo: tiros ? 'solto' : 'leve', titulo: tiros ? 'Leve com 5 acelerações' : 'Corrida leve',
    passos:[bl('leve',{km}), ...(tiros ? [bl('leve',{seg:60}), ...repeticoes('forte',0,20,5,{seg:60})] : [])]});

  // ---- escolhe os dias dos treinos fortes, longe do longão e entre si
  function diasFortes(dias, longo, n) {
    const c = dias.filter(d => d !== longo), dist = (a,b) => Math.min((a-b+7)%7, (b-a+7)%7);
    if (n <= 0) return [];
    let best = null, nota = -1;
    const tenta = arr => { const t = [...arr, longo]; let m = 9, s = 0; for (let i=0;i<t.length;i++) for (let j=0;j<i;j++) { const x = dist(t[i],t[j]); m = Math.min(m,x); s += x; } if (m*10+s > nota) { nota = m*10+s; best = arr; } };
    if (n === 1) c.forEach(a => tenta([a])); else c.forEach((a,i) => c.slice(i+1).forEach(b => tenta([a,b])));
    return best || [];
  }

  // ---- Início: sessões do Couch to 5K do NHS (minutos: + corre, - caminha)
  const C25K = [
    [r(1,1.5,8)], [r(1.5,2,6)], [[1.5,-1.5,3,-3,1.5,-1.5,3]], [[3,-1.5,5,-2.5,3,-1.5,5]],
    [[5,-3,5,-3,5],[8,-5,8],[20]], [[5,-3,8,-3,5],[10,-3,10],[25]], [[25]], [[28]], [[30]]
  ];
  function r(c, w, n) { const a = []; for (let i=0;i<n;i++) { a.push(c); if (i<n-1) a.push(-w); } return a; }

  // longão de cada semana de construção. Com "semanas" no cfg, o total é fixo e o alívio é contado de trás para frente
  function longoes({nivel, prova, maior, semanas}) {
    const alvo = ALVO[nivel][prova], marat = prova === '42', L = [], B = semanas ? semanas - (marat ? 3 : 2) : 0;
    const minimo = nivel === 'base' || prova === '5' ? 7 : marat && nivel === 'performance' ? 13 : 10;
    let topo = piso(Math.min(maior, alvo)), cheio = false;
    for (let w = 1; w < 60; w++) {
      if (B ? (B-w) % 4 === 0 && w !== B && w > 2 : w % 4 === 0) { L.push({km:piso(topo*.75), corte:true, topo}); cheio = false; continue; }
      if (marat && cheio && w !== B) { L.push({km:piso(topo*.75), topo}); cheio = false; continue; } // não repete o maior longão em semanas seguidas
      if (w > 1) topo = Math.min(alvo, Math.max(topo, piso(topo * 1.1)));
      L.push({km:topo, topo}); cheio = topo >= alvo;
      if (B ? w >= B : w >= minimo && cheio) break;
    }
    return L;
  }

  // encaixa o plano na data da prova: devolve {inicio, semanas} ou {primeira} com a data mais próxima possível
  function encaixa(cfg, hoje) {
    const fim = cfg.prova === '42' ? 3 : 2, natural = longoes({...cfg, semanas:0}).length + fim, cabe = Math.floor((difDias(hoje, cfg.data) + 1) / 7);
    const serve = n => { const L = longoes({...cfg, semanas:n}); return n >= fim + 4 && L[L.length-1].topo >= BASTA[cfg.prova]; };
    const n = Math.min(cabe, Math.max(natural, cfg.prova === '42' ? 24 : 16));
    if (n > 0 && serve(n)) return {semanas:n, inicio:soma(cfg.data, 1 - 7*n)};
    let m = fim + 4; while (m < 60 && !serve(m)) m++;
    return {primeira:soma(hoje, 7*m - 1), minimo:m};
  }

  function gerar(cfg) {
    const {nivel, prova, dias, longo, inicio, maior, kmSemana, ref} = cfg, pid = cfg.pid;
    let cont = 0; const sem = [], id = () => pid + '-' + (++cont);
    const p5 = ref ? riegel(ref, 5) / 5 : PADRAO5K[nivel];
    const desloc = d => (d - diaSemana(inicio) + 7) % 7;
    const fecha = (foco, ts, extra) => sem.push({foco, ...extra, treinos: ts.map(t => ({id:id(), ...t, km: Math.round(kmDe(t.passos,p5)*10)/10, kmForte: Math.round(kmForte(t.passos,p5)*10)/10})).sort((a,b) => desloc(a.dia)-desloc(b.dia))});

    if (nivel === 'inicio') {
      const ord = [...dias].sort((a,b) => desloc(a)-desloc(b));
      C25K.forEach((w, i) => fecha(i < 4 ? 'Alternar corrida e caminhada' : i < 6 ? 'Aumentar o tempo sem parar' : 'Consolidar a corrida contínua',
        ord.map((dia, k) => { const s = w[k] || w[0]; const t = s.filter(x=>x>0).reduce((a,b)=>a+b,0);
          return {dia, tipo: s.length > 1 ? 'cc' : 'continuo', titulo: s.length > 1 ? `Correr e caminhar, ${String(t).replace('.',',')} min correndo` : `Correr ${t} min sem parar`,
            passos:[bl('cam',{seg:300,q:1}), ...s.map(x => bl(x>0?'leve':'cam',{seg:Math.abs(x)*60})), bl('cam',{seg:300,d:1})]}; })));
      return {versao:1, cfg, semanas:sem, mudancas:[], ignorados:[]};
    }

    // longão: sobe no máximo 10% sobre o maior recente, com uma semana aliviada a cada 4
    const alvo = ALVO[nivel][prova], L = longoes(cfg), marat = prova === '42';
    const nd = dias.length, parte = {3:.42,4:.35,5:.3,6:.27}[nd];
    const L1 = L[0].km, v1 = Math.max(L1*1.5, Math.min(kmSemana*1.05, L1/parte*1.25));
    const nQ = nivel === 'performance' ? 2 : nivel === 'evolucao' && nd >= 5 ? 2 : 1, B = L.length;

    // os treinos fortes ficam sempre nos mesmos dias, também nas semanas com um só, para não colar na semana seguinte
    const base = diasFortes(dias, longo, nQ), longe = d => Math.min((d-longo+7)%7, (longo-d+7)%7);
    const fortes = n => n >= base.length ? base : n ? [[...base].sort((a,b) => longe(b)-longe(a))[0]] : [];
    L.forEach((s, i) => {
      const w = i+1, f = w / B, fase = f <= .35 ? 0 : f <= .75 ? 1 : 2;
      const V = v1 * (marat ? 1 + (s.topo / L1 - 1) * .7 : s.topo / L1) * (s.corte ? .75 : 1), ts = [{dia:longo, tipo:'longo', titulo:'Longão', passos:[bl('leve',{km:s.km})]}];
      let q = [];
      const verba = V * (!s.corte && s.km < s.topo ? .85 : 1) * (nivel === 'base' ? .12 : nQ === 2 ? (nd === 4 ? .08 : .092) : .16);
      if (s.corte && nivel !== 'base') q = ['teste'];
      else if (nivel === 'base') q = w < 3 || s.corte ? [] : [['fartlek','ladeira'],['fartlek','limiar'],['prova','limiar']][fase][w%2];
      else {
        const par = [['ladeira','fartlek'],['intervalado','limiar'],['intervaladoLongo','prova']][fase];
        q = nQ === 2 ? par : [par[w%2]];
      }
      q = [].concat(q);
      const dq = fortes(q.length);
      q.forEach((t, k) => ts.push({dia:dq[k], ...(t === 'teste'
        ? {tipo:'teste', titulo:'Teste de 3 km', forte:true, passos:[bl('leve',{km:1.5,q:1}), bl('vo2',{km:3}), bl('leve',{km:1,d:1})]}
        : qualidade(t, verba, L[Math.max(0,i-1)].topo, p5, prova, w >> (nQ === 2 ? 0 : 1)))}));
      const resto = dias.filter(d => d !== longo && !dq.includes(d)), usado = ts.reduce((a,t) => a + kmDe(t.passos,p5), 0);
      const cada = resto.length ? meio(Math.max(nivel === 'base' ? 2 : 3, Math.min(s.topo*.75, 16, (V-usado)/resto.length))) : 0;
      resto.forEach((dia,k) => ts.push({dia, ...leve(Math.min(cada, s.topo), k === 0 && w > 1 && !s.corte && cada >= 3 && cada + 1.3 <= L[i-1].topo)}));
      fecha(s.corte ? 'Semana aliviada: o corpo assimila o treino' : ['Construir a base','Ganhar velocidade e resistência','Treinar para a prova'][fase], ts, {corte:!!s.corte, fase});
    });

    // semanas finais (duas, ou três na maratona) com menos volume e a mesma intensidade
    const T = L[B-1].topo, vT = v1 * (marat ? 1 + (T/L1 - 1) * .7 : T / L1), dq = fortes(1);
    (marat ? [[.65,.72,.09],[.4,.5,.07]] : [[.6,.6,.08]]).forEach(([pl, pv, pq], k) => {
      const ts = [{dia:longo, tipo:'longo', titulo:'Longão reduzido', passos:[bl('leve',{km:piso(T*pl)})]}, {dia:dq[0], ...(nivel === 'base' ? qualidade('fartlek', vT*.07, T, p5, prova) : marat && !k ? qualidade('prova', vT*pq, T, p5, prova, 1) : qualidade('intervalado', Math.max(1.6, Math.min(5, vT*pq)), T, p5, prova))}];
      const r1 = dias.filter(d => d !== longo && d !== dq[0]), u1 = ts.reduce((a,t)=>a+kmDe(t.passos,p5),0);
      r1.forEach(dia => ts.push({dia, ...leve(Math.max(2.5, Math.min(T*.5, 12, meio((vT*pv-u1)/r1.length))))}));
      fecha('Reduzir o volume para chegar descansado', ts, {corte:true, fase:3});
    });
    const diaProva = cfg.data ? diaSemana(cfg.data) : longo;
    const antes = dias.filter(d => desloc(d) < desloc(diaProva)).sort((a,b) => desloc(a)-desloc(b)), kmA = Math.max(2.5, Math.min(6, meio(vT*.3/Math.max(1,nd-1))));
    if (antes.length > 2 && desloc(diaProva) - desloc(antes[antes.length-1]) === 1) antes.pop(); // véspera livre
    const final2 = antes.map((dia,k) => ({dia, ...leve(kmA, k === antes.length-1 && nivel !== 'base')}));
    final2.push({dia:diaProva, tipo:'corrida', titulo:'Dia da prova: ' + nomeProva(prova), forte:true, passos:[bl('prova',{km:PROVA[prova]})]});
    fecha('Semana da prova', final2, {corte:true, fase:3, prova:true});
    return {versao:1, cfg, semanas:sem, mudancas:[], ignorados:[]};
  }

  // ---- consultas
  const dataTreino = (pl, w, t) => soma(pl.cfg.inicio, w*7 + (t.dia - diaSemana(pl.cfg.inicio) + 7) % 7);
  const semanaDe = (pl, hoje) => Math.floor(difDias(pl.cfg.inicio, hoje) / 7);
  const acha = (pl, id) => { for (let w=0; w<pl.semanas.length; w++) { const t = pl.semanas[w].treinos.find(t => t.id === id); if (t) return {w, t}; } return null; };
  const copia = x => JSON.parse(JSON.stringify(x));
  const br = (n, c=1) => Number(n).toFixed(c).replace(/\.?0+$/,'').replace('.', ',');
  const reescala = (t, km) => { t.passos = [bl('leve',{km})]; t.km = km; t.kmForte = 0; t.forte = false; };

  // ---- mudanças no plano: sempre devolvem um plano novo e registram o motivo
  function mudar(pl, hoje, texto, fn) { const n = copia(pl); fn(n); n.mudancas.unshift({em:hoje, texto}); n.mudancas = n.mudancas.slice(0,40); return n; }
  function mover(pl, id, dia, todas, hoje, feitos) {
    const {w, t} = acha(pl, id), de = t.dia, nomes = ['segunda','terça','quarta','quinta','sexta','sábado','domingo'];
    return mudar(pl, hoje, `${t.titulo}: de ${nomes[de]} para ${nomes[dia]}${todas ? ', em todas as próximas semanas' : ''}, a seu pedido.`, n => n.semanas.forEach((s, i) => {
      if (i < w || (i > w && !todas) || (n.cfg.data && s.treinos.some(x => x.tipo === 'corrida' && (x.dia === de || x.dia === dia))) || s.treinos.some(x => feitos[x.id] && (x.dia === de || x.dia === dia))) return;
      s.treinos.forEach(x => { x.dia = x.dia === de ? dia : x.dia === dia ? de : x.dia; });
      s.treinos.sort((a,b) => dataTreino(n,i,a) < dataTreino(n,i,b) ? -1 : 1); }));
  }
  function aliviarSemana(n, w, feitos) { n.semanas[w]?.treinos.forEach(t => { if (feitos[t.id] || t.tipo === 'corrida' || n.cfg.nivel === 'inicio') return;
    const km = Math.max(2, piso(t.km*.8)); if (t.forte) { t.tipo = 'leve'; t.titulo = 'Corrida leve (no lugar do treino forte)'; } else if (t.tipo === 'solto') { t.tipo = 'leve'; t.titulo = 'Corrida leve'; } reescala(t, km); }); }
  const refazIds = (s, tag) => { s = copia(s); s.treinos.forEach(t => t.id += tag); return s; };

  // ---- avisos: regras abertas, cada uma com o motivo
  function avisos(pl, regs, hoje) {
    const out = [], lista = Object.values(regs).sort((a,b) => a.data < b.data ? -1 : 1), w = semanaDe(pl, hoje), N = pl.semanas.length;
    const ult = d => lista.filter(x => difDias(x.data, hoje) >= 0 && difDias(x.data, hoje) < d);
    const dor = ult(7).filter(x => x.dor > 0).pop(), wn = Math.max(0, Math.min(w, N-1)), ini = pl.cfg.nivel === 'inicio';
    if (dor) out.push(dor.dor > 1
      ? {id:'dor'+dor.id, tom:'alerta', titulo:'Você registrou dor forte', texto:'Pare de correr até passar e procure um médico ou fisioterapeuta. Dor que muda sua passada não é cansaço normal.', acao:ini ? null : {nome:'Trocar treinos fortes por leves', faz:p => mudar(p,hoje,'Semana aliviada em 20% e sem treino forte, porque você registrou dor.', n => aliviarSemana(n,wn,regs))}}
      : {id:'dor'+dor.id, tom:'alerta', titulo:'Você sentiu um incômodo', texto:'Se continuar no próximo treino, troque por caminhada ou descanso. Se piorar, procure um profissional de saúde.', acao:ini ? null : {nome:'Aliviar esta semana', faz:p => mudar(p,hoje,'Semana aliviada em 20% e sem treino forte, porque você registrou incômodo.', n => aliviarSemana(n,wn,regs))}});
    if (w >= 2 && w < N + 12) {
      let paradas = 0; for (let i = Math.min(w,N)-1; i >= 0 && !pl.semanas[i].treinos.some(t => regs[t.id]); i--) paradas++;
      paradas += Math.max(0, w - N);
      if (paradas >= 2 && !ult(14).length && pl.cfg.data) { if (w < N) out.push({id:'volta'+w, tom:'alerta', titulo:`Você ficou ${paradas} semanas sem registrar`, texto:`A data da prova não muda, então o plano não pode ser adiado. Volte com 20% a menos esta semana.${paradas > 2 ? ' Com essa pausa, considere uma distância menor ou outra data.' : ''}`, acao:{nome:'Aliviar esta semana', faz:p => mudar(p,hoje,`Semana aliviada em 20% e sem treino forte, na volta de ${paradas} semanas de pausa.`, n => aliviarSemana(n,wn,regs))}}); }
      else if (paradas >= 2 && !ult(14).length) out.push({id:'volta'+w, tom:'normal', titulo:`Você ficou ${paradas} semanas sem registrar`, texto:'O plano pode voltar para a semana em que você parou, com 20% a menos na primeira semana.', acao:{nome:'Retomar de onde parei', faz:p => mudar(p,hoje,`Plano adiado ${paradas} semanas depois de uma pausa. A primeira semana volta 20% mais leve.`, n => { n.cfg.inicio = soma(n.cfg.inicio, paradas*7); aliviarSemana(n, w-paradas, regs); })}});
    }
    if (w >= 1 && w < N && !out.some(a => a.id.startsWith('volta'))) {
      const s = pl.semanas[w-1], f = s.treinos.filter(t => regs[t.id]).length;
      if (s.treinos.length >= 2 && f < s.treinos.length/2 && !pl.semanas[w].treinos.some(t => regs[t.id])) out.push({id:'rep'+s.treinos[0].id, tom:'normal', titulo:`Semana passada: ${f} de ${s.treinos.length} treinos`, ...(pl.cfg.data ? {texto:'Não tente compensar os treinos perdidos. Como a data da prova é fixa, siga em frente com esta semana um pouco mais leve.', acao:{nome:'Aliviar 20% desta semana', faz:p => mudar(p,hoje,`Semana aliviada em 20%, porque você fez ${f} de ${s.treinos.length} treinos na anterior.`, n => aliviarSemana(n,wn,regs))}} : {texto:'Repetir a semana é mais seguro do que pular uma etapa. O fim do plano anda uma semana para frente.', acao:{nome:'Repetir a semana', faz:p => mudar(p,hoje,`Semana ${w} repetida, porque você fez ${f} de ${s.treinos.length} treinos.`, n => n.semanas.splice(w,0,refazIds(n.semanas[w-1],'r')))}})});
    }
    const pesados = ult(7).filter(x => ['leve','solto','longo'].includes(x.tipo) && x.esforco >= 7);
    if (pesados.length >= 2 && !dor && !ini && w < N) out.push({id:'pes'+pesados[1].id, tom:'normal', titulo:'Os treinos leves estão pesados', texto:'Em dois treinos leves nos últimos 7 dias você marcou esforço 7 ou mais. Isso costuma ser cansaço acumulado.', acao:{nome:'Aliviar 20% desta semana', faz:p => mudar(p,hoje,'Semana aliviada em 20%, porque dois treinos leves saíram pesados.', n => aliviarSemana(n,wn,regs))}});
    if (!ini && w >= 0 && w < N) {
      const ref30 = lista.filter(x => x.km && difDias(x.data,hoje) >= 0 && difDias(x.data, hoje) <= 30).map(x => x.km);
      if (difDias(pl.cfg.inicio, hoje) <= 30) ref30.push(pl.cfg.maior);
      const mx = Math.max(0, ...ref30), lg = pl.semanas[w].treinos.find(t => t.tipo === 'longo' && !regs[t.id]);
      if (lg && mx > 0 && lg.km > mx*1.1 + .05) { const novo = piso(mx*1.1);
        out.push({id:'salto'+lg.id, tom:'normal', titulo:`Longão desta semana: melhor até ${br(novo)} km`, texto:`Sua maior corrida nos últimos 30 dias foi de ${br(mx)} km e o plano pede ${br(lg.km)} km. Passar de 10% acima da maior corrida recente foi ligado a mais lesões.`, acao:{nome:`Ajustar para ${br(novo)} km`, faz:p => mudar(p,hoje,`Longão ajustado de ${br(lg.km)} para ${br(novo)} km, no limite de 10% acima da sua maior corrida recente.`, n => reescala(acha(n,lg.id).t, novo))}}); }
    }
    const t = lista.filter(x => (x.tipo === 'teste' || x.tipo === 'corrida') && x.kmRef && x.segRef && (x.salvo || Infinity) > (pl.cfg.ref?.ts || 0)).pop();
    if (t && !ini) { const novo = {km:t.kmRef, seg:t.segRef, ts:pl.cfg.ref?.ts || 0}, a = pl.cfg.ref ? riegel(pl.cfg.ref,5) : 0, b = riegel(novo,5);
      if (!a || Math.abs(b-a)/a > .01) out.push({id:'ref'+t.id+Math.round(b), tom:'bom', titulo: !a ? 'Já dá para calcular seus ritmos' : b < a ? 'Você está mais rápido' : 'Seus ritmos estão acima do momento', texto:`Pelo seu resultado de ${br(t.kmRef)} km, a estimativa para 5 km é ${tempo(b)}${a ? ` (antes ${tempo(a)})` : ''}.`, acao:{nome:'Atualizar meus ritmos', faz:p => mudar(p,hoje,`Ritmos recalculados pelo resultado de ${br(t.kmRef)} km em ${tempo(t.segRef)}.`, n => { n.cfg.ref = novo; })}}); }
    return out.filter(a => !pl.ignorados.includes(a.id));
  }

  const tempo = s => { s = Math.round(s); const h = Math.floor(s/3600), m = Math.floor(s%3600/60), x = String(s%60).padStart(2,'0'); return h ? `${h}:${String(m).padStart(2,'0')}:${x}` : `${m}:${x}`; };
  const lerTempo = v => { v = String(v||'').trim(); if (!/^\d{1,3}(:\d{1,2}){0,2}$/.test(v)) return 0; const p = v.split(':').map(Number); if (p.slice(1).some(x => x > 59)) return 0; return p.length === 3 ? p[0]*3600+p[1]*60+p[2] : p.length === 2 ? p[0]*60+p[1] : p[0]*60; };

  return {DIAS, NIVEIS, PROVA, nomeProva, gerar, ritmos, riegel, avisos, mover, mudar, acha, dataTreino, semanaDe, encaixa, iso, data, soma, difDias, diaSemana, tempo, lerTempo, br, piso};
})();
if (typeof module !== 'undefined') module.exports = Plano;
