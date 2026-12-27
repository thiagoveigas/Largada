// A cena do app: um corredor na crista do morro. p vai de 0 (madrugada) a 1 (sol alto), conforme o avanço no plano.
const Cena = (() => {
  const LUZ = [ // céu no alto, no meio, no horizonte, sol, serra distante, serra próxima
    [0,  '#0d0716','#2a1036','#6b2148','#ff7a50','#33143c','#1f0d28'],
    [.4, '#1c0c2e','#6a1f4c','#e2574c','#ffb27a','#5a2148','#301332'],
    [.7, '#35164a','#b03c58','#ff9264','#ffe0ae','#8a3450','#47193c'],
    [1,  '#6a3560','#f0795f','#ffcf8f','#fff6dc','#b95660','#642a47']
  ];
  const rgb = h => [1,3,5].map(i => parseInt(h.slice(i,i+2),16)), mis = (a,b,k) => a + (b-a)*k;
  function luz(p) { let i = 0; while (i < LUZ.length-2 && p > LUZ[i+1][0]) i++; const a = LUZ[i], b = LUZ[i+1], k = (p-a[0])/(b[0]-a[0]);
    return a.slice(1).map((c,j) => { const x = rgb(c), y = rgb(b[j+1]); return `rgb(${x.map((v,n) => Math.round(mis(v,y[n],k)))})`; }); }
  // corpo em silhueta: cada membro afina de uma articulação para a outra
  const f = n => n.toFixed(1);
  function membro(x1, y1, r1, x2, y2, r2) { const a = Math.atan2(y2-y1, x2-x1), s = Math.sin(a), c = Math.cos(a);
    return `M${f(x1+s*r1)} ${f(y1-c*r1)}A${r1} ${r1} 0 0 0 ${f(x1-s*r1)} ${f(y1+c*r1)}L${f(x2-s*r2)} ${f(y2+c*r2)}A${r2} ${r2} 0 0 0 ${f(x2+s*r2)} ${f(y2-c*r2)}Z`; }
  const pe = (x, y, g) => `<path transform="translate(${x} ${y}) rotate(${g})" d="M-3.4-3.5Q-5.2 1.5-3.6 3.6L9.5 4Q12.6 3.6 11 1.2Q6-.4 3.2-4Z"/>`;
  const braco = (o, c, m) => `<path d="${membro(...o,3.7,...c,2.9)}${membro(...c,2.9,...m,1.9)}"/><circle cx="${m[0]}" cy="${m[1]}" r="2.7"/>`;
  const perna = (q, jo, t, g) => `<path d="${membro(...q,7.6,...jo,4.6)}${membro(jo[0],jo[1],4.4,jo[0]*.62+t[0]*.38,jo[1]*.62+t[1]*.38,4.5)}${membro(jo[0]*.62+t[0]*.38,jo[1]*.62+t[1]*.38,4.5,...t,2.2)}"/>${pe(t[0],t[1]+1.5,g)}`;
  const CORPO = {
    corre: `<path d="M9.5-104.5q-1.500-7.5 6-8.300q7.200-.4 8 6.300l1.900 3.600q-.2 1-1.500 1q.2 4.500-3.400 4.700l-2.600.1l.2 4.500l-8-.6q1.200-4 .6-6.500q-1.300-2-1.200-4.800z"/><path d="M8-92.500q8.500-1 10 5.500q.8 9-4 18.500q-2.500 6-3 13.500l-15.500-.5q-1.500-9 2.500-17q2.600-7 3.600-14q1.400-5 6.400-6z"/>`
      + perna([4,-55],[25,-43],[17,-19],16) + perna([1,-54],[-7,-28],[-29,-14],62) + braco([12,-86],[20,-68],[33,-77]) + braco([8,-86],[-9,-77],[-5,-61]),
    anda: `<path d="M1.500-104.500q-1.500-7.500 6-8.300q7.200-.4 7.600 6.300l1.700 3.600q-.2 1-1.500 1q.2 4.500-3.400 4.700l-2.400.1l.2 4.500l-8-.2q1.200-4.200.8-6.900q-1-2-1-4.800z"/><path d="M1.500-92.500q8.500-.5 9.500 6q.6 9-2 18q-1.500 6-1.200 13.500l-14.800 0q-1.800-9 .5-17q1.200-7 1.600-14q1-5.500 6.400-6.500z"/>`
      + perna([1,-55],[11,-29],[15,-4],-8) + perna([-1,-55],[-6,-29],[-19,-8],38) + braco([5,-86],[10,-67],[19,-55]) + braco([1,-86],[-8,-68],[-9,-51])
  };
  const ESTRELAS = [[30,40],[74,92],[120,30],[158,120],[205,60],[250,24],[292,98],[338,52],[372,130],[52,150],[318,160],[186,16],[96,190],[352,200],[24,214],[268,150]];
  let n = 0;
  return function (p, {pose = 'corre', classe = '', x = 178, tam = 1, y = 0} = {}) {
    p = Math.max(0, Math.min(1, p)); const id = 'c' + (++n), [a,b,c,sol,longe,perto] = luz(p), sy = mis(322, 232, p), sx = x + 26;
    return `<svg class="cena ${classe}" viewBox="0 ${y} 400 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".38" stop-color="${b}"/><stop offset=".62" stop-color="${c}"/></linearGradient><radialGradient id="${id}b"><stop offset="0" stop-color="${sol}" stop-opacity=".85"/><stop offset=".35" stop-color="${sol}" stop-opacity=".32"/><stop offset="1" stop-color="${sol}" stop-opacity="0"/></radialGradient></defs>
    <rect y="-20" width="400" height="640" fill="url(#${id}a)"/><g fill="#fff" opacity="${Math.max(0,.85-p*1.7)}">${ESTRELAS.map(([x,y],i) => `<circle cx="${x}" cy="${y}" r="${i%3 ? .8 : 1.3}"/>`).join('')}</g>
    <g class="c1"><circle cx="${sx}" cy="${sy}" r="215" fill="url(#${id}b)"/><circle cx="${sx}" cy="${sy}" r="66" fill="${sol}"/><g fill="${sol}" opacity=".28"><path d="M-20 196q90-9 190 0q-90 7-190 0zM210 178q80-8 210 0q-110 8-210 0zM250 232q70-6 170 0q-90 6-170 0zM-10 244q60-5 120 0q-60 5-120 0z"/></g></g>
    <path class="c2" fill="${longe}" d="M-40 330V276q34-18 62-8q12-52 34-54q20 0 32 46q30-10 58 8q40-22 82-4q34-30 70-10q18-20 34-16q36 8 48 30q30-8 62 6V340z"/>
    <path class="c3" fill="${perto}" d="M-40 350V300q50-22 104-6q60-18 120 0q70-24 130-2q60-14 126 6V360z"/>
    <g class="c4"><path fill="#140a17" d="M-60 640V322q90-20 190-20q120-3 330 24V640z"/><path d="M-60 322q90-20 190-20q120-3 330 24" fill="none" stroke="${sol}" stroke-opacity=".5" stroke-width="1.2"/>
    <g transform="translate(${x} ${x < 150 ? 303 : 302.5}) scale(${tam})"><g transform="translate(1.3 -.6)" fill="${sol}">${CORPO[pose]}</g><g fill="#140a17">${CORPO[pose]}</g></g></g></svg>`;
  };
})();
