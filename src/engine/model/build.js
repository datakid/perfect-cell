import { diag } from '../diagnostics.js';
import { CONST, EXP, FN, IDENT, NAMES, RELRE } from '../constants.js';

function tok(s) {
  const out = [], re = /\s*(?:((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([A-Za-z_]\w*)|(\S))/gi; let m;
  while ((m = re.exec(s)) && m[0] !== '') out.push(m[1] != null ? { t: 'n', v: +m[1] } : m[2] != null ? { t: 'i', v: m[2] } : { t: m[3] });
  return out;
}

function compile(src, S) {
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

function prep(raw) {
  let t = raw.replace(/(#|\/\/).*$/, '').trim(), m, vary = [];
  if (!t) return { k: 'none' };
  if ((m = t.match(/^tolerance\s+(\S+)$/i))) return { k: 'tol', v: m[1] };
  t = t.replace(/[≤⩽]/g, '<=').replace(/[≥⩾]/g, '>=').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/[$€£]/g, '')
    .replace(/\b(?:is |are )?(?:greater than or equal to|at least|no less than|not less than)\b/gi, '>=')
    .replace(/\b(?:is |are )?(?:less than or equal to|at most|no more than|not more than|up to)\b/gi, '<=')
    .replace(/\b(?:is |are )?(?:greater than|more than|above)\b/gi, '>')
    .replace(/\b(?:is |are )?(?:less than|below|under)\b/gi, '<')
    .replace(/\bplus\b/gi, '+').replace(/\bminus\b/gi, '-').replace(/\b(?:times|multiplied by)\b/gi, '*').replace(/\bdivided by\b/gi, '/')
    .replace(/\s*\bsquared\b/gi, '^2').replace(/\s*\bcubed\b/gi, '^3').replace(/\s*percent\b/gi, '%').replace(/%\s*of\b/gi, '% *');
  if ((m = t.match(/^(.*?\S)\s+(?:by changing|by varying|by adjusting|by|changing|varying|adjusting)\s+([a-z_][\w\s,]*)$/i))) { t = m[1]; vary = NAMES(m[2]); }
  if ((m = t.match(/^(?:vary|change|adjust|find|solve for|solve|what is|what are|unknowns?)\s+([a-z_][\w\s,]*?)\s*\??$/i))) return { k: 'vary', vary: NAMES(m[1]) };
  if ((m = t.match(/^(?:integers?|whole)\s+([a-z_][\w\s,]*)$/i) || t.match(/^([a-z_][\w\s,]*?)\s+(?:is|are)\s+(?:an?\s+)?(?:integers?|whole(?:\s+numbers?)?)$/i))) return { k: 'int', names: NAMES(m[1]), vary };
  t = t.replace(/^(.+?)\s+(?:is\s+|are\s+)?between\s+(.+?)\s+and\s+(.+)$/i, '$2 <= $1 <= $3').replace(/\b(?:is equal to|equal to|equals|is|are)\b/gi, '=');
  if ((m = t.match(/^(maximi[sz]e|minimi[sz]e|max|min)\s+(?!\()(.+)$/i))) return { k: 'obj', dir: /^ma/i.test(m[1]) ? -1 : 1, t: m[2], vary };
  if ((m = t.match(/^(?:make\s+)?(.+?)\s+as\s+(large|big|high|great|small|low|little)\s+as\s+possible$/i))) return { k: 'obj', dir: /^(l[ao]|b|h|g)/i.test(m[2]) && !/^(low|little)/i.test(m[2]) ? -1 : 1, t: m[1], vary };
  if ((m = t.match(/^([a-z_]\w*)\s*(?:=\s*)?\?\s*(.*)$/i) || t.match(/^([a-z_]\w*)\s*=\s*(.+?)\s*\?$/i))) return { k: 'ask', name: m[1].toLowerCase(), g: m[2], vary };
  return { k: 'rel', t, vary };
}

export function build(text) {
  const lines = text.split('\n'), P = lines.map(prep), want = new Set(), ints = new Set(), guess = new Map(), defs = new Map(), cons = [], out = [], tol = { feas: 1e-7, whole: 1e-6, audit: 1e-6, set: 0 };
  const S = { names: [], idx: new Map(), claimed: new Set(), slot(n, d) { let i = this.idx.get(n); if (i === undefined) { i = this.names.length; this.idx.set(n, i); this.names.push(d); } return i; } };
  let obj = null, strict = false, auto = null, ask = false;
  for (const p of P) {
    (p.vary || []).forEach(n => want.add(n));
    if (p.k === 'ask') want.add(p.name);
    if (p.k === 'int') p.names.forEach(n => S.claimed.add(n));
    if (p.k === 'rel' || p.k === 'obj') { const q = p.t.split(RELRE); if (q.length === 3 && IDENT.test(q[0].trim())) S.claimed.add(q[0].trim().toLowerCase()); }
  }
  want.forEach(n => S.claimed.add(n));
  const rel = (t, line) => {
    const parts = t.split(RELRE);
    if (parts.length === 1) { const e = compile(t, S); return { k: 'val', f: e.f }; }
    if (parts.length === 3 && /^=+$/.test(parts[1]) && IDENT.test(parts[0].trim())) {
      const nm = parts[0].trim(), key = nm.toLowerCase(), e = compile(parts[2], S), s = S.slot(key, nm);
      if (!defs.has(s) && !want.has(key)) { defs.set(s, { slot: s, f: e.f, ids: e.ids, line }); return { k: 'def', slot: s }; }
      if (want.has(key) && !e.ids.size && !guess.has(s)) { const v = e.f([]); guess.set(s, v); return { k: 'unk', slot: s, was: v }; }
    }
    const es = parts.filter((_, j) => j % 2 === 0).map(x => compile(x, S)), made = [];
    for (let j = 1; j < parts.length; j += 2) {
      const a = es[(j - 1) / 2], b = es[(j + 1) / 2], o = parts[j].replace(/=/g, '');
      if (parts[j] === '<' || parts[j] === '>') strict = true;
      made.push({ op: o || '=', l: a.f, r: b.f, ids: new Set([...a.ids, ...b.ids]), line, s: 1 });
    }
    cons.push(...made);
    return { k: 'con', cons: made };
  };
  P.forEach((p, i) => {
    let R = { k: p.k };
    try {
      (p.vary || []).forEach(n => S.slot(n, n));
      if (p.k === 'int') { R = { k: 'decl', tag: 'whole' }; p.names.forEach(n => ints.add(S.slot(n, n))); }
      else if (p.k === 'vary') R = { k: 'decl', tag: 'free' };
      else if (p.k === 'ask') { R = { k: 'unk', slot: S.slot(p.name, p.name) }; if (p.g) { const e = compile(p.g, S); if (e.ids.size) throw Error('starting guess must be a number'); guess.set(R.slot, e.f([])); } }
      else if (p.k === 'obj') { let b = p.t; const q = b.split(RELRE); if (q.length === 3) { rel(b, i); b = q[0]; } const e = compile(b, S); obj = { sign: p.dir, f: e.f, ids: e.ids, line: i, label: b.trim() }; R = { k: 'obj' }; }
      else if (p.k === 'rel') R = rel(p.t, i);
      else if (p.k === 'tol') { const v = Number(p.v); if (tol.set) throw Error('tolerance already set'); if (!(v >= 1e-12 && v <= 1e-3)) throw Error('tolerance must be a number from 1e-12 to 1e-3'); tol.set = v; tol.feas = v; tol.whole = tol.audit = 10 * v; R = { k: 'decl', tag: '± ' + EXP(v) }; }
    } catch (e) { R = diag(e.message); }
    out.push(R);
  });
  const order = [], st = new Map();
  const visit = s => {
    const d = defs.get(s); if (!d) return;
    const q = st.get(s); if (q === 2) return;
    if (q === 1) { defs.delete(s); cons.push({ op: '=', l: E => E[s], r: d.f, ids: new Set([...d.ids, s]), line: d.line, s: 1 }); out[d.line] = { k: 'unk', slot: s }; return; }
    st.set(s, 1); d.ids.forEach(visit); st.set(s, 2);
    if (defs.has(s)) order.push(d);
  };
  [...defs.keys()].forEach(visit);
  const N = S.names.length;
  let unk = S.names.map((_, s) => s).filter(s => !defs.has(s));
  const run = x => { const E = new Float64Array(N); for (let i = 0; i < unk.length; i++) E[unk[i]] = x[i]; for (const d of order) E[d.slot] = d.f(E); return E; };
  const holds = (c, E) => { const d = (c.l(E) - c.r(E)) * c.s; return c.op === '=' ? Math.abs(d) <= tol.audit : (c.op === '<' ? d : -d) <= tol.audit; };
  if (!unk.length && (obj || cons.length)) {
    const seen = new Set(), walk = s => { if (seen.has(s)) return; seen.add(s); const d = defs.get(s); d && d.ids.forEach(walk); };
    [...cons, ...(obj ? [obj] : [])].forEach(c => c.ids.forEach(walk));
    const cand = [...seen].filter(s => defs.has(s) && !defs.get(s).ids.size), E = run([]), broken = cons.some(c => !holds(c, E));
    if (obj || broken) {
      if (cand.length === 1) { const s = cand[0], d = defs.get(s), v = d.f([]); defs.delete(s); order.splice(order.indexOf(d), 1); guess.set(s, v); out[d.line] = { k: 'unk', slot: s, was: v }; unk = [s]; auto = S.names[s]; }
      else ask = cand.length > 1 || !!obj;
    }
  }
  const g0 = unk.map((s, i) => guess.has(s) ? guess.get(s) : 1 + .137 * i), E0 = run(g0);
  cons.forEach(c => { const m = Math.max(1, Math.abs(c.l(E0)), Math.abs(c.r(E0))); c.s = isFinite(m) ? 1 / m : 1; });
  let sf = 1; if (obj) { const v = Math.abs(obj.f(E0)); if (isFinite(v) && v > 1) sf = 1 / v; }
  return { lines, out, names: S.names, idx: S.idx, unk, uset: new Set(unk), g0, ints: unk.map((s, i) => ints.has(s) ? i : -1).filter(i => i >= 0), cons, obj, run, holds, sf, ask, auto, strict, tol, err: out.findIndex(r => r.k === 'err') };
}

