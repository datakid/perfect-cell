import { CONST, EXP, FN } from '../constants.js';
import { diag, errorRow } from '../diagnostics.js';
import { statement } from '../parse/statements.js';
import { expandPhrases } from '../parse/lexer.js';
import { parse, ParseError } from '../parse/parser.js';
import { resolveNames } from '../parse/ast.js';
import { compileFloat } from '../eval/float.js';

const RELSET = new Set(['<=', '>=', '=<', '=>', '==', '=', '<', '>']);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isRel = k => k.t === 'op' && RELSET.has(k.v);
const open = k => k && k.t === 'op' && k.v === '(';

function split(tokens) {
  const parts = [[]], ops = [];
  for (const k of tokens) {
    if (isRel(k)) {
      ops.push(k);
      parts.push([]);
    } else parts[parts.length - 1].push(k);
  }
  return { parts, ops };
}

const single = part => part.length === 1 && part[0].t === 'name';

function touch(tokens, upTo, S) {
  for (let i = 0; i < upTo && i < tokens.length; i++) {
    const k = tokens[i];
    if (k.t !== 'name') continue;
    const key = k.text.toLowerCase();
    if (has(FN, key) && open(tokens[i + 1])) continue;
    if (!S.claimed.has(key) && has(CONST, key)) continue;
    S.slot(key, k.text);
  }
}

function compile(tokens, S, line) {
  let ast;
  try {
    ast = parse(tokens, line);
  } catch (e) {
    if (e instanceof ParseError) touch(tokens, e.consumed, S);
    throw e;
  }
  const ids = new Set();
  const tree = resolveNames(ast, n => {
    if (!S.claimed.has(n.key) && has(CONST, n.key)) return { t: 'konst', s: n.s, line, key: n.key };
    const slot = S.slot(n.key, n.raw);
    ids.add(slot);
    return { t: 'var', s: n.s, line, slot };
  });
  return { f: compileFloat(tree), ids };
}

const expanded = p => ({ tokens: p.tokens && expandPhrases(p.tokens), expr: p.expr && expandPhrases(p.expr), rel: p.rel && expandPhrases(p.rel), guess: p.guess && expandPhrases(p.guess) });

export function build(text) {
  const lines = text.split('\n'), P = lines.map(statement), X = P.map(expanded), want = new Set(), ints = new Set(), guess = new Map(), defs = new Map(), cons = [], out = [], diagnostics = [], tol = { feas: 1e-7, whole: 1e-6, audit: 1e-6, set: 0, line: -1 };
  const S = { names: [], idx: new Map(), claimed: new Set(), slot(n, d) { let i = this.idx.get(n); if (i === undefined) { i = this.names.length; this.idx.set(n, i); this.names.push(d); } return i; } };
  let obj = null, strict = false, auto = null, ask = false;
  P.forEach((p, i) => {
    (p.vary || []).forEach(n => want.add(n));
    if (p.k === 'ask') want.add(p.name);
    if (p.k === 'int') p.names.forEach(n => S.claimed.add(n));
    const full = p.k === 'rel' ? X[i].tokens : p.k === 'obj' ? X[i].rel : null;
    if (full) {
      const q = split(full);
      if (q.ops.length === 1 && single(q.parts[0])) S.claimed.add(q.parts[0][0].text.toLowerCase());
    }
  });
  want.forEach(n => S.claimed.add(n));
  const side = (q, j, line) => {
    if (q.parts[j].length) return compile(q.parts[j], S, line);
    const o = j === 0 ? q.ops[0] : q.ops[j - 1];
    if (!o) throw new ParseError('E_UNFINISHED', [lines[line].length, lines[line].length]);
    throw new ParseError('E_EMPTY_SIDE', [o.from, o.to], { op: o.v, side: j === 0 ? 'before' : 'after' });
  };
  const rel = (tokens, line) => {
    const q = split(tokens);
    if (q.ops.length === 0) return { k: 'val', f: side(q, 0, line).f };
    if (q.ops.length === 1 && /^=+$/.test(q.ops[0].v) && single(q.parts[0])) {
      const nm = q.parts[0][0].text, key = nm.toLowerCase(), e = side(q, 1, line), s = S.slot(key, nm);
      if (!defs.has(s) && !want.has(key)) { defs.set(s, { slot: s, f: e.f, ids: e.ids, line }); return { k: 'def', slot: s }; }
      if (want.has(key) && !e.ids.size && !guess.has(s)) { const v = e.f([]); guess.set(s, v); return { k: 'unk', slot: s, was: v }; }
    }
    const es = q.parts.map((_, j) => side(q, j, line)), made = [];
    for (let j = 0; j < q.ops.length; j++) {
      const a = es[j], b = es[j + 1], v = q.ops[j].v, o = v.replace(/=/g, '');
      if (v === '<' || v === '>') strict = true;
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
      else if (p.k === 'ask') {
        R = { k: 'unk', slot: S.slot(p.name, p.name) };
        if (p.guess) {
          const g = X[i].guess, e = compile(g, S, i);
          if (e.ids.size) throw new ParseError('E_GUESS_NOT_NUMBER', [g[0].from, g[g.length - 1].to]);
          guess.set(R.slot, e.f([]));
        }
      }
      else if (p.k === 'obj') {
        if (p.rel) rel(X[i].rel, i);
        const e = compile(X[i].expr, S, i);
        obj = { sign: p.dir, f: e.f, ids: e.ids, line: i, label: p.label };
        R = { k: 'obj' };
      }
      else if (p.k === 'rel') R = rel(X[i].tokens, i);
      else if (p.k === 'tol') {
        const v = Number(p.v);
        if (tol.set) throw new ParseError('E_TOLERANCE_TWICE', p.span, { n: tol.line + 1 });
        if (!(v >= 1e-12 && v <= 1e-3)) throw new ParseError('E_TOLERANCE_RANGE', p.span);
        tol.set = v; tol.line = i; tol.feas = v; tol.whole = tol.audit = 10 * v;
        R = { k: 'decl', tag: '± ' + EXP(v) };
      }
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      const d = diag(e.code, i, e.s[0], e.s[1], e.args);
      diagnostics.push(d);
      R = errorRow(d);
    }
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
  return { lines, out, names: S.names, idx: S.idx, unk, uset: new Set(unk), g0, ints: unk.map((s, i) => ints.has(s) ? i : -1).filter(i => i >= 0), cons, obj, run, holds, sf, ask, auto, strict, tol, diagnostics, err: out.findIndex(r => r.k === 'err') };
}
