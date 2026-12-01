const FN = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10, exp: Math.exp, min: Math.min, max: Math.max, round: Math.round, floor: Math.floor, ceil: Math.ceil, sign: Math.sign };
const CONST = { pi: Math.PI, e: Math.E };
const IDENT = /^[A-Za-z_]\w*$/, RELRE = /(<=|>=|=<|=>|==|=|<|>)/;
const NAMES = s => s.toLowerCase().split(/[\s,]+|\band\b/).filter(Boolean);
const BUDGET = { start: 4e6, whole: 1.5e6, tree: 1.5e7, exact: 1.2e9 };
const EXP = v => (+v.toPrecision(3)).toExponential().replace('-', '−');
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const viol = c => { let m = 0; for (const h of c.h) m = Math.max(m, Math.abs(h)); for (const g of c.g) m = Math.max(m, g); return m; };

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

function build(text) {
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
    } catch (e) { R = { k: 'err', err: e.message }; }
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

function linsolve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-300)) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; }
  return x;
}

function lm(R, x0, maxIt = 90) {
  let x = x0.slice(), r = R(x), c = dot(r, r), lam = 1e-3; const n = x.length;
  if (!isFinite(c)) return null;
  for (let it = 0; it < maxIt && c > 1e-26; it++) {
    const J = [];
    for (let j = 0; j < n; j++) { const h = 1e-7 * Math.max(1, Math.abs(x[j])), xs = x.slice(); xs[j] += h; const rj = R(xs); J.push(r.map((v, i) => (rj[i] - v) / h)); }
    const A = [], g = [];
    for (let a = 0; a < n; a++) { g.push(-dot(J[a], r)); A.push(J.map(Jb => dot(J[a], Jb))); }
    let moved = false;
    for (let k = 0; k < 14 && !moved; k++) {
      const d = linsolve(A.map((row, i) => row.map((v, j) => i === j ? v + lam * (v + 1e-12) : v)), g);
      if (d) { const xn = x.map((v, i) => v + d[i]), rn = R(xn), cn = dot(rn, rn); if (cn < c) { if ((c - cn) / c < 1e-15) it = maxIt; x = xn; r = rn; c = cn; lam = Math.max(lam / 5, 1e-12); moved = true; } }
      if (!moved) lam *= 6;
    }
    if (!moved) break;
  }
  return x;
}

function grad(F, x) {
  const g = [];
  for (let i = 0; i < x.length; i++) { const h = 1e-6 * Math.max(1, Math.abs(x[i])), a = x.slice(), b = x.slice(); a[i] += h; b[i] -= h; g.push((F(a) - F(b)) / (2 * h)); }
  return g;
}

function bfgs(F, x, maxIt, lim) {
  const n = x.length, eye = () => x.map((_, i) => x.map((_, j) => +(i === j)));
  let H = eye(), fx = F(x), g = grad(F, x);
  for (let it = 0; it < maxIt; it++) {
    let d = H.map(r => -dot(r, g)), sl = dot(d, g);
    if (!(sl < 0)) { H = eye(); d = g.map(v => -v); sl = -dot(g, g); }
    if (!(-sl > 1e-20)) break;
    let a = 1, xn, fn;
    for (;;) { xn = x.map((v, i) => v + a * d[i]); fn = F(xn); if (fn <= fx + 1e-4 * a * sl) break; a *= .5; if (a < 1e-13) return x; }
    if (xn.some(v => Math.abs(v) > lim)) return xn;
    const gn = grad(F, xn), s = xn.map((v, i) => v - x[i]), y = gn.map((v, i) => v - g[i]), sy = dot(s, y);
    if (sy > 1e-16) { const Hy = H.map(r => dot(r, y)), k = (sy + dot(y, Hy)) / (sy * sy); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) H[i][j] += k * s[i] * s[j] - (Hy[i] * s[j] + s[i] * Hy[j]) / sy; }
    const tiny = Math.abs(fx - fn) <= 1e-15 * (1 + Math.abs(fx));
    x = xn; fx = fn; g = gn;
    if (tiny) break;
  }
  return x;
}

function auglag(C, x0, nh, ng, tol = 1e-9) {
  let x = x0.slice(), mu = 10, pv = Infinity, dx = 0;
  const lh = Array(nh).fill(0), lg = Array(ng).fill(0), lim = 1e7 * (1 + Math.max(...x0.map(Math.abs)));
  if (!C(x).ok) return null;
  for (let o = 0; o < 40; o++) {
    const F = z => { const c = C(z); if (!c.ok) return NaN; let s = c.f; for (let i = 0; i < nh; i++) s += lh[i] * c.h[i] + mu / 2 * c.h[i] * c.h[i]; for (let i = 0; i < ng; i++) { const q = Math.max(0, lg[i] + mu * c.g[i]); s += (q * q - lg[i] * lg[i]) / (2 * mu); } return s; };
    const xn = bfgs(F, x, 120, lim), c = C(xn);
    if (!c.ok || xn.some(v => Math.abs(v) > lim)) { if (mu >= 1e10) return { x: xn, drift: true }; mu *= 10; continue; }
    dx = Math.max(...xn.map((v, i) => Math.abs(v - x[i]) / (1 + Math.abs(v)))); x = xn;
    const v = viol(c);
    for (let i = 0; i < nh; i++) lh[i] += mu * c.h[i];
    for (let i = 0; i < ng; i++) lg[i] = Math.max(0, lg[i] + mu * c.g[i]);
    if (v < tol && dx < 1e-9 && o) break;
    if (v > .25 * pv) mu = Math.min(mu * 5, 1e10);
    pv = v;
  }
  return { x, drift: dx > 1e-4 };
}

function polish(C, x) {
  const c = C(x), act = c.g.map(g => g > -1e-5);
  if (!c.h.length && !act.some(Boolean)) return x;
  const xp = lm(z => { const q = C(z); return q.ok ? [...q.h, ...q.g.filter((_, i) => act[i])] : [NaN]; }, x, 40), cp = xp && C(xp);
  return cp && cp.ok && viol(cp) <= Math.max(1e-10, viol(c)) && cp.f <= c.f + 1e-5 * (1 + Math.abs(c.f)) ? xp : x;
}

function linear(M) {
  const n = M.unk.length, H = 1024, pts = [3, 5, 8].map(k => M.unk.map((_, i) => ((i + 1) * k * 7919 % 997) / 9.97 - 50));
  const form = F => {
    const z = Array(n).fill(0), c = F(z), a = [];
    if (!isFinite(c)) return null;
    for (let j = 0; j < n; j++) { z[j] = H; const u = F(z); z[j] = -H; const d = F(z); z[j] = 0; if (!isFinite(u) || !isFinite(d)) return null; a.push((u - d) / (2 * H)); }
    for (const p of pts) { let s = c, w = Math.abs(c); for (let j = 0; j < n; j++) { s += a[j] * p[j]; w += Math.abs(a[j] * p[j]); } if (!(Math.abs(F(p) - s) <= 1e-9 * (1 + w))) return null; }
    return { a, c };
  };
  const A = [], ops = [], b = [];
  for (const k of M.cons) {
    const q = form(x => { const E = M.run(x); return k.l(E) - k.r(E); });
    if (!q) return null;
    const s = Math.max(...q.a.map(Math.abs)) || 1;
    A.push(q.a.map(v => v / s)); ops.push(k.op); b.push(-q.c / s);
  }
  let c = Array(n).fill(0);
  if (M.obj) { const q = form(x => M.obj.f(M.run(x))); if (!q) return null; const s = Math.max(...q.a.map(Math.abs)) || 1; c = q.a.map(v => M.obj.sign * v / s); }
  return { A, ops, b, c };
}

function simplex(A, ops, b, c, feas = 1e-7, W = { work: 0 }) {
  const m = A.length, n = c.length, EPS = 1e-9;
  let w = 2 * n;
  const sc = ops.map(o => o === '=' ? -1 : w++), a0 = w, T = [], B = [];
  w += m; W.work += m * w;
  for (let i = 0; i < m; i++) {
    const sg = b[i] < 0 || (b[i] === 0 && ops[i] === '>') ? -1 : 1, r = new Float64Array(w + 1);
    for (let j = 0; j < n; j++) { r[j] = sg * A[i][j]; r[n + j] = -r[j]; }
    if (sc[i] >= 0) r[sc[i]] = sg * (ops[i] === '<' ? 1 : -1);
    r[w] = sg * b[i];
    if (sc[i] >= 0 && r[sc[i]] > 0) B.push(sc[i]); else { r[a0 + i] = 1; B.push(a0 + i); }
    T.push(r);
  }
  const pivot = (l, e, z) => {
    const r = T[l], p = r[e];
    for (let j = 0; j <= w; j++) r[j] /= p;
    for (let i = 0; i < m; i++) if (i !== l) { const f = T[i][e]; if (f) for (let j = 0; j <= w; j++) T[i][j] -= f * r[j]; }
    const f = z[e]; if (f) for (let j = 0; j <= w; j++) z[j] -= f * r[j];
    B[l] = e; W.work += m * w;
  };
  const run = cost => {
    const z = new Float64Array(w + 1);
    for (let j = 0; j <= w; j++) { let s = j < w ? cost[j] : 0; for (let i = 0; i < m; i++) s -= cost[B[i]] * T[i][j]; z[j] = s; }
    for (let it = 0; it < 20000; it++) {
      let e = -1, l = -1, best = Infinity;
      for (let j = 0; j < a0; j++) if (z[j] < -EPS) { e = j; break; }
      if (e < 0) return -z[w];
      for (let i = 0; i < m; i++) if (T[i][e] > EPS) { const q = T[i][w] / T[i][e]; if (q < best - 1e-12 || (Math.abs(q - best) <= 1e-12 && B[i] < B[l])) { best = q; l = i; } }
      if (l < 0) return -Infinity;
      pivot(l, e, z);
    }
    return NaN;
  };
  const p1 = run(new Float64Array(w).fill(1, a0));
  if (!isFinite(p1)) return null;
  if (p1 > Math.max(feas, 1e-9) * (1 + Math.max(0, ...b.map(Math.abs)))) return { status: 'infeasible' };
  const z0 = new Float64Array(w + 1);
  for (let i = 0; i < m; i++) if (B[i] >= a0) { let e = -1; for (let j = 0; j < a0; j++) if (Math.abs(T[i][j]) > EPS) { e = j; break; } if (e >= 0) pivot(i, e, z0); }
  const c2 = new Float64Array(w);
  for (let j = 0; j < n; j++) { c2[j] = c[j]; c2[n + j] = -c[j]; }
  const f = run(c2), x = Array(n).fill(0);
  if (f !== f) return null;
  for (let i = 0; i < m; i++) { const k = B[i]; if (k < n) x[k] += T[i][w]; else if (k < 2 * n) x[k - n] -= T[i][w]; }
  return { status: f === -Infinity ? 'unbounded' : 'optimal', x, f };
}

function milp(L, ints, R, tol = { feas: 1e-7, whole: 1e-6 }) {
  const n = L.c.length; let best = null, cut = false, frac = false, unb = null;
  R.work = R.work || 0;
  const go = ex => {
    if (R.nodes++ > 3000 || R.work > BUDGET.exact) { cut = true; return; }
    const r = simplex(L.A.concat(ex.map(e => e[0])), L.ops.concat(ex.map(e => e[1])), L.b.concat(ex.map(e => e[2])), L.c, tol.feas, R);
    if (!r) { cut = true; return; }
    if (r.status === 'unbounded') { unb = r; return; }
    if (r.status !== 'optimal') return;
    frac = true;
    if (best && r.f >= best.f - 1e-9) return;
    const i = ints.find(j => Math.abs(r.x[j] - Math.round(r.x[j])) > tol.whole);
    if (i === undefined) { ints.forEach(j => r.x[j] = Math.round(r.x[j])); best = r; return; }
    const fl = Math.floor(r.x[i]), u = Array(n).fill(0); u[i] = 1;
    const dn = ex.concat([[u, '<', fl]]), up = ex.concat([[u, '>', fl + 1]]);
    for (const e of r.x[i] - fl < .5 ? [dn, up] : [up, dn]) go(e);
  };
  go([]);
  if (unb) return unb;
  if (best) return { ...best, cut };
  return cut ? null : { status: 'infeasible', frac };
}

function solve(M) {
  const t0 = performance.now(), n = M.unk.length, R = { alts: [], notes: [], nodes: 0, runs: 0, work: 0 }, T = M.tol, sz = M.names.length + M.cons.length + 1;
  if (T.set) R.notes.push('Tolerance set: rules within ' + EXP(T.feas) + ', whole numbers and audit within ' + EXP(T.audit) + '.');
  const audit = x => { const E = M.run(x); let v = 0; for (const c of M.cons) { const d = (c.l(E) - c.r(E)) * c.s; v = Math.max(v, c.op === '=' ? Math.abs(d) : c.op === '<' ? d : -d); } for (const i of M.ints) v = Math.max(v, Math.abs(x[i] - Math.round(x[i]))); return v; };
  const fin = (status, x) => { R.status = status; R.x = x; R.E = M.run(x); R.f = M.obj ? M.obj.f(R.E) : null; R.resid = audit(x); R.trust = R.trust || (status === 'solved' ? 'verified' : 'local'); R.ms = performance.now() - t0; return R; };
  if (!M.lines.some(l => l.trim())) return fin('empty', []);
  if (!n) { const E = M.run([]), bad = M.cons.some(c => !M.holds(c, E)); return fin(M.obj || (bad && M.ask) ? 'ask' : bad ? 'false' : 'calc', []); }
  if (!M.obj && !M.cons.length) return fin('free', M.g0);
  const nh = M.cons.filter(c => c.op === '=').length, cap = M.ints.length ? BUDGET.whole : BUDGET.start;
  const mkC = (lo, hi) => x => {
    R.work += sz;
    const E = M.run(x), h = [], g = [];
    for (const c of M.cons) { const v = (c.l(E) - c.r(E)) * c.s; c.op === '=' ? h.push(v) : g.push(c.op === '<' ? v : -v); }
    for (let i = 0; i < n; i++) { if (lo[i] > -Infinity) g.push(lo[i] - x[i]); if (hi[i] < Infinity) g.push(x[i] - hi[i]); }
    const f = M.obj ? M.obj.sign * M.obj.f(E) * M.sf : 0;
    return { h, g, f, ok: isFinite(f) && h.every(isFinite) && g.every(isFinite) };
  };
  const starts = (k, lo, hi, seed) => {
    let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, clamp = (v, i) => Math.min(hi[i], Math.max(lo[i], v)), a = [seed.map(clamp)];
    for (let j = 1; j < k; j++) { const w = [1, 10, 100, 1000][j % 4] * (j > 8 ? 3 : 1); a.push(seed.map((g, i) => clamp(g + (rnd() * 2 - 1) * w, i))); }
    return a;
  };
  const far = (a, b) => a.some((v, i) => Math.abs(v - b[i]) > 1e-5 * (1 + Math.abs(v)));
  const relax = (lo, hi, k, seed) => {
    const C = mkC(lo, hi), ng = C(seed).g.length, w0 = R.work, sols = [], r0 = R.runs; let near = null, j = 0;
    for (const s0 of starts(k, lo, hi, seed)) {
      if (j++ && R.work - w0 > cap) break;
      R.runs++;
      let x, drift = false;
      if (M.obj) { const r = auglag(C, s0, nh, ng, Math.min(1e-9, T.feas / 10)); if (!r) continue; x = polish(C, r.x); drift = r.drift; }
      else x = lm(z => { const c = C(z); return c.ok ? [...c.h, ...c.g.map(v => Math.max(0, v))] : [NaN]; }, s0);
      const c = x && C(x); if (!c || !c.ok) continue;
      const q = { x, f: c.f, v: viol(c), drift };
      if (!near || q.v < near.v) near = q;
      if (q.v <= T.feas) sols.push(q);
    }
    if (!sols.length) return { ...(near || { x: seed, f: 0, v: Infinity, drift: false }), ok: false, alts: [] };
    if (M.obj) sols.sort((a, b) => a.f - b.f);
    const alts = [];
    if (!M.obj && nh >= n) for (const q of sols.slice(1)) if (alts.length < 5 && far(q.x, sols[0].x) && alts.every(a => far(a.x, q.x))) alts.push(q);
    return { ...sols[0], ok: true, alts, tried: R.runs - r0, agree: sols.filter(q => Math.abs(q.f - sols[0].f) <= 1e-6 * (1 + Math.abs(sols[0].f))).length };
  };
  const inf = v => Array(n).fill(v), L = linear(M);
  if (L) {
    const r = M.ints.length ? milp(L, M.ints, R, T) : simplex(L.A, L.ops, L.b, L.c, T.feas, R);
    if (r && r.status !== 'infeasible' && (r.status === 'unbounded' || audit(r.x) <= T.audit)) {
      R.method = 'exact simplex' + (M.ints.length ? ' + branch & bound' : ''); R.trust = r.cut || (M.ints.length && r.status === 'unbounded') ? 'local' : 'proven'; R.runs = 1;
      if (M.ints.length && r.status === 'optimal') R.notes.push(r.cut ? 'Search stopped early after ' + R.nodes + ' sub-problems. A better whole-number answer may exist.' : 'Whole numbers proven by branch and bound across ' + R.nodes + ' sub-problems.');
      if (r.status === 'optimal' && !M.obj && !M.ints.length && n <= 8) {
        R.ranges = M.unk.map((_, j) => [1, -1].map(d => { const c = Array(n).fill(0); c[j] = d; const q = simplex(L.A, L.ops, L.b, c, T.feas, R); return q && q.status === 'optimal' ? q.x[j] : -d * Infinity; }));
        R.unique = R.ranges.every(q => q[1] - q[0] <= 1e-7 * (1 + Math.abs(q[0])));
        R.notes.push(R.unique ? 'Unique answer.' : 'Many answers fit. Each name shows its full range.');
      }
      if (M.strict) R.notes.push('Strict < and > are treated as ≤ and ≥.');
      if (M.auto) R.notes.push('Nothing marked free. Moved ' + M.auto + ', the only input involved.');
      return fin(r.status === 'unbounded' ? 'unbounded' : M.obj ? 'optimal' : 'solved', r.x);
    }
    if (r && r.status === 'infeasible') { R.trust = 'proven'; R.proof = r.frac ? 'Feasible with fractions. No whole-number answer exists.' : 'These linear rules contradict each other.'; }
    R.nodes = 0;
  }
  const root = relax(inf(-Infinity), inf(Infinity), M.obj ? (n <= 2 ? 8 : 5) : (n <= 3 ? 20 : 10), M.g0);
  if (R.proof && !M.ints.length && root.ok) { R.proof = null; R.trust = null; }
  let res = root;
  if (M.ints.length && root.ok && !root.drift && !R.proof) {
    let best = null; const wb = R.work;
    const bb = (lo, hi, r) => {
      if (R.nodes++ > 80 || R.work - wb > BUDGET.tree) return;
      if (!r.ok || (best && (!M.obj || r.f >= best.f - 1e-9))) return;
      const i = M.ints.find(j => Math.abs(r.x[j] - Math.round(r.x[j])) > T.whole);
      if (i === undefined) { M.ints.forEach(j => r.x[j] = Math.round(r.x[j])); best = r; return; }
      const fl = Math.floor(r.x[i]), dn = [lo, hi.slice()], up = [lo.slice(), hi];
      dn[1][i] = fl; up[0][i] = fl + 1;
      for (const [l, h] of r.x[i] - fl < .5 ? [dn, up] : [up, dn]) bb(l, h, relax(l, h, 2, r.x));
    };
    bb(inf(-Infinity), inf(Infinity), root);
    res = best || { ...root, ok: false, drift: false };
    R.notes.push(best ? 'Whole numbers found by branch and bound across ' + R.nodes + ' sub-problems.' : 'Feasible with fractions. No whole-number answer found.');
  }
  R.alts = res.alts || [];
  R.method = (M.obj ? 'augmented Lagrangian + BFGS' : 'Levenberg–Marquardt') + (M.ints.length ? ' + branch & bound' : '');
  if (res.ok && M.obj && !M.ints.length) R.notes.push(res.agree + ' of ' + res.tried + ' starting points reached this value.');
  if (R.proof) R.notes.push(R.proof);
  if (res.ok && !M.obj && nh < n && !M.ints.length && !R.proof) R.notes.push(n + ' unknowns, ' + nh + ' equation' + (nh === 1 ? '' : 's') + ': many answers fit. Showing the one nearest the start.');
  if (M.strict) R.notes.push('Strict < and > are treated as ≤ and ≥.');
  if (M.auto) R.notes.push('Nothing marked free. Moved ' + M.auto + ', the only input involved.');
  return fin(R.proof ? 'infeasible' : !res.ok ? (res.drift ? 'unbounded' : 'infeasible') : res.drift ? 'unbounded' : M.obj ? 'optimal' : 'solved', res.x);
}

const EX = [
  { n: 'Best price', d: 'Maximize a formula by moving one input', t: '# What price makes the most money?\nprice = 12\ncost = 4.50\nunits = 1000 - 60 * price\nprofit = (price - cost) * units\n\nmaximize profit by changing price' },
  { n: 'Loan I can afford', d: 'Goal seek: hit a target, work backwards', t: '# How big a loan does 1500 a month cover?\nloan = 250000\nrate = 6.5% / 12\nmonths = 30 * 12\npayment = loan * rate / (1 - (1 + rate)^-months)\n\npayment = 1500 by changing loan' },
  { n: 'Workshop mix', d: 'Limited wood and hours, best product mix', t: '# Chairs and tables from limited wood and hours\nchairs = ?\ntables = ?\nprofit = 45 chairs + 80 tables\n\n5 chairs + 20 tables <= 400     # wood\n10 chairs + 15 tables <= 450    # hours\nchairs >= 0\ntables >= 0\nmaximize profit' },
  { n: 'Fence against a wall', d: 'Nonlinear goal with an equation to respect', t: '# 120 m of fence, one side is a wall. Biggest pen?\nwidth = ?\ndepth = ?\nfence = width + 2 depth\narea = width * depth\n\nfence = 120\nwidth >= 0\ndepth >= 0\nmaximize area' },
  { n: 'Two mystery numbers', d: 'Equations with more than one answer', t: '# Two numbers add to 10 and multiply to 21\na + b = 10\na * b = 21' },
  { n: 'Pack the van', d: 'Whole numbers only', t: '# Most value under 40 kg, whole items only\ncrates, barrels, sacks are whole\ncrates between 0 and 4\nbarrels between 0 and 2\nsacks between 0 and 6\n\n9 crates + 13 barrels + 4 sacks <= 40\nmaximize 70 crates + 110 barrels + 28 sacks' },
  { n: 'Plain words', d: 'No symbols at all', t: '# Symbols are optional\nx plus y is 30\nx is at least 2 times y\ny is at least 4\nminimize 3x + 5y' }
];
const SPEC = [
  [1, 'Pipeline', 'prep, build, classify, solve, audit. The engine is DOM-free: PerfectCell.build(text) then PerfectCell.solve(model).'],
  [1, 'Result contract', '{status, trust, x, E, f, resid, ranges, unique, alts, notes, method, work, ms}. status: empty, calc, false, ask, free, solved, optimal, infeasible, unbounded.'],
  [1, 'Trust on every answer', 'proven = exact method, certain. verified = every rule rechecked at the reported values. unproven = local search. No number ships without one.'],
  [1, 'Independent audit', 'Every answer is re-evaluated against the original lines by code the solvers do not share. An exact answer that fails audit falls back to the numeric path.'],
  [1, 'Exact linear path', 'Linear sheets go to two-phase simplex with Bland rule; whole numbers add branch and bound. Gives proven optimum, proven infeasible, proven unbounded.'],
  [1, 'Ranges', 'Linear sheet with no goal: min and max of every unknown, and a proof when the answer is unique.'],
  [1, 'Numeric path', 'Levenberg-Marquardt for equations, augmented Lagrangian with BFGS for goals, seeded multi-start, agreement count reported.'],
  [1, 'Tolerances', 'One documented set: feasibility 1e-7 scaled, whole 1e-6, audit 1e-6. A line such as “tolerance 1e-9” sets feasibility; whole and audit follow at ten times it.'],
  [1, 'Determinism', 'Same sheet gives the same answer bit for bit. Work budgets replace clock cut-offs. Seeded starts only.'],
  [0, 'AST and exact derivatives', 'Replace closures with an AST. Automatic differentiation, symbolic linear, quadratic and convex detection instead of numeric probing.'],
  [0, 'Exact arithmetic', 'BigInt rationals for linear sheets. 1/3 prints as 1/3. No rounding anywhere on the proven path.'],
  [0, 'Proven nonlinear roots', 'Interval Newton or Krawczyk: enclose each root, prove it exists, list all roots inside a stated box.'],
  [0, 'Proven nonlinear optimum', 'Convex sheets promote to proven. Otherwise interval branch and bound with a budget and a reported gap.'],
  [0, 'Quadratic goals', 'Dedicated QP solver for quadratic goal with linear rules. Proven when convex.'],
  [0, 'Explain infeasible', 'Smallest set of conflicting lines, highlighted, with the cheapest single change that fixes it.'],
  [0, 'Sensitivity', 'Shadow price for each tight rule and how far each input can move before the answer changes.'],
  [0, 'Units', '5 kg, 3 m/s, 20%, currency. Convert automatically, refuse to add metres to seconds.'],
  [0, 'Language', 'if/then/else, lists with sum and avg, ranges 1..12, pasted spreadsheet tables, dates, x in {1,2,5}, strict inequalities with real meaning.'],
  [0, 'Errors', 'Every unreadable line gets a caret position and one suggested fix. Never reinterpret silently. Warn on a name used once.'],
  [0, 'Scale', '500 unknowns and 2000 rules under 200 ms: bounded revised simplex with LU, presolve, best-bound search, cuts.'],
  [0, 'Worker', 'Engine in a worker, cancellable, with progress and a budget. Main thread never blocks.'],
  [0, 'Test corpus', '300 sheets with known answers across LP, MILP, roots and nonlinear goals, runnable in CI and in-app with ?selftest.'],
  [0, 'Sharing', 'Sheet in the URL hash, CSV and JSON export, print view, installable offline, undo history per sheet.'],
  [0, 'Accessibility', 'Full keyboard use, results announced per line, contrast AA in both themes.']
];
export { FN, CONST, IDENT, RELRE, NAMES, BUDGET, EXP, dot, viol, tok, compile, prep, build, linsolve, lm, grad, bfgs, auglag, polish, linear, simplex, milp, solve, EX as examples, SPEC as spec };
