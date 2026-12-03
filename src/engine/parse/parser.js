import { CONST, FN } from '../constants.js';

function tok(s) {
  const out = [], re = /\s*(?:((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([A-Za-z_]\w*)|(\S))/gi; let m;
  while ((m = re.exec(s)) && m[0] !== '') out.push(m[1] != null ? { t: 'n', v: +m[1] } : m[2] != null ? { t: 'i', v: m[2] } : { t: m[3] });
  return out;
}

export function compile(src, S) {
  const t = tok(src), ids = new Set(); let p = 0;
  const eat = c => t[p] && t[p].t === c && ++p;
  const show = k => k.t === 'n' || k.t === 'i' ? k.v : k.t;
  const primary = () => {
    const k = t[p++];
    if (!k) throw Error('unfinished');
    if (k.t === 'n') { const v = k.v; return () => v; }
    if (k.t === '(') { const a = add(); if (!eat(')')) throw Error('missing )'); return a; }
    if (k.t === 'i') {
      const n = k.v.toLowerCase();
      if (FN[n] && t[p] && t[p].t === '(') { p++; const a = [add()]; while (eat(',')) a.push(add()); if (!eat(')')) throw Error('missing )'); const f = FN[n], a0 = a[0]; return a.length === 1 ? E => f(a0(E)) : E => f(...a.map(g => g(E))); }
      if (!S.claimed.has(n) && n in CONST) { const v = CONST[n]; return () => v; }
      const i = S.slot(n, k.v); ids.add(i); return E => E[i];
    }
    throw Error('unexpected “' + show(k) + '”');
  };
  const postfix = () => { let a = primary(); while (eat('%')) { const x = a; a = E => x(E) / 100; } return a; };
  const power = () => { const a = postfix(); if (eat('^')) { const b = unary(); return E => Math.pow(a(E), b(E)); } return a; };
  const unary = () => { if (eat('-')) { const a = unary(); return E => -a(E); } eat('+'); return power(); };
  const term = () => {
    let a = unary();
    for (;;) {
      const k = t[p]; if (!k) break;
      if (k.t === '*' || k.t === '/') { p++; const b = unary(), x = a; a = k.t === '*' ? E => x(E) * b(E) : E => x(E) / b(E); continue; }
      const pt = t[p - 1].t;
      if (k.t === '(' || ((pt === 'n' || pt === ')' || pt === '%') && k.t === 'i') || (pt === ')' && k.t === 'n')) { const b = power(), x = a; a = E => x(E) * b(E); continue; }
      break;
    }
    return a;
  };
  const add = () => { let a = term(); for (;;) { if (eat('+')) { const b = term(), x = a; a = E => x(E) + b(E); } else if (eat('-')) { const b = term(), x = a; a = E => x(E) - b(E); } else break; } return a; };
  const f = add();
  if (p < t.length) throw Error(t[p].t === 'i' && t[p - 1].t === 'i' ? 'join words with _ : ' + t[p - 1].v + '_' + t[p].v : 'unexpected “' + show(t[p]) + '”');
  return { f, ids };
}

