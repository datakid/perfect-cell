import { CONST, EXP, FN } from '../constants.js';
import { diag, errorRow, fix, byChanging, nearest, functionNames, trailingOperator, extraArguments, withoutGap, reversedRange, nearestLimit } from '../diagnostics.js';
import { statement } from '../parse/statements.js';
import { expandPhrases } from '../parse/lexer.js';
import { RESERVED } from '../parse/phrases.js';
import { parse, ParseError } from '../parse/parser.js';
import { foldLists, tablesOf } from '../parse/lists.js';
import { Q } from '../num/rational.js';
import { children, resolveNames, walk } from '../parse/ast.js';
import { unitPositions, unitKey, applyUnits } from './unit-scan.js';
import { checkUnits, literalUnit } from './unit-check.js';
import { applyCurrency } from './currency.js';
import { unitEntry, unitSymbols, dimEqual, formatDim, parseUnit, UNITS } from './units.js';
import { compileFloat } from '../eval/float.js';
import { affine, affineExact } from '../eval/affine.js';
import { quadExact } from '../eval/quad.js';
import { classOf, worst } from '../classify/classify.js';

const RELSET = new Set(['<=', '>=', '=<', '=>', '==', '=', '<', '>']);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isRel = k => k.t === 'op' && RELSET.has(k.v);
const open = k => k && k.t === 'op' && k.v === '(';
const spanOf = tokens => [tokens[0].from, tokens[tokens.length - 1].to];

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

function firstCall(n, unknown) {
  if (n.t === 'mul' && n.callLike && unknown(n.a.key)) return n;
  for (const c of children(n)) {
    const hit = firstCall(c, unknown);
    if (hit) return hit;
  }
  return null;
}

const UNIT_ALIAS = { mile: 'mi', miles: 'mi', metre: 'm', meter: 'm', metres: 'm', meters: 'm', kilometre: 'km', kilometer: 'km', kilometres: 'km', kilometers: 'km', in: 'inch', inches: 'inch', feet: 'ft', foot: 'ft', yard: 'yd', yards: 'yd', gram: 'g', grams: 'g', kilogram: 'kg', kilograms: 'kg', pound: 'lb', pounds: 'lb', lbs: 'lb', ounce: 'oz', ounces: 'oz', second: 's', seconds: 's', sec: 's', minute: 'min', minutes: 'min', hour: 'h', hours: 'h', litre: 'L', liter: 'L', litres: 'L', liters: 'L' };
const unitList = () => unitSymbols().filter(w => /^[A-Za-z]/.test(w)).join(', ');
const nearestUnit = w => {
  const same = unitSymbols().filter(u => u.toLowerCase() === w.toLowerCase());
  if (same.length === 1) return same[0];
  if (UNIT_ALIAS[w.toLowerCase()]) return UNIT_ALIAS[w.toLowerCase()];
  return nearest(w, unitSymbols());
};

const trees = new WeakMap();

function treeOf(tokens, line) {
  const hit = trees.get(tokens[0]);
  if (hit && hit.count === tokens.length && hit.line === line) return hit.ast;
  const ast = parse(tokens, line);
  trees.set(tokens[0], { count: tokens.length, line, ast });
  return ast;
}

function compile(tokens, S, line, known) {
  let ast;
  try {
    ast = treeOf(tokens, line);
  } catch (e) {
    if (e instanceof ParseError) touch(tokens, e.consumed, S);
    throw e;
  }
  if (ast.display) {
    const got = parseUnit(ast.display.unit);
    if (!got.ok) throw new ParseError('E_UNIT_UNKNOWN', ast.display.s, { u: got.unit || ast.display.unit, list: unitList() });
  }
  if (known.units && known.units.size) ast = applyUnits(ast, known.units);
  ast = known.money(ast, line);
  const bad = firstCall(ast, key => !known(key));
  if (bad) throw new ParseError('E_UNKNOWN_FUNCTION', bad.a.s, { name: bad.a.raw });
  const ids = new Set();
  const tree = resolveNames(ast, n => {
    if (!S.claimed.has(n.key) && has(CONST, n.key)) return { t: 'konst', s: n.s, line, key: n.key };
    const slot = S.slot(n.key, n.raw);
    ids.add(slot);
    return { t: 'var', s: n.s, line, slot };
  });
  return { f: compileFloat(tree), ids, ast: ast.display ? { ...tree, display: ast.display } : tree };
}

const expanded = p => ({ tokens: p.tokens && expandPhrases(p.tokens), expr: p.expr && expandPhrases(p.expr), rel: p.rel && expandPhrases(p.rel), guess: p.guess && expandPhrases(p.guess) });

function moneyRates(ast, currency, text) {
  const out = [];
  const beside = ([from, to], slash) => currency.some(c => (c.from >= from && c.to <= to) || (c.to <= from && !text.slice(c.to, from).trim()) || (c.from >= to && c.to <= slash && !text.slice(to, c.from).trim()));
  const visit = n => {
    if (!n || typeof n !== 'object') return;
    if (n.t === 'div' && n.a.t === 'num' && n.b.t === 'name' && unitEntry(n.b.raw) && beside(n.a.s, n.b.s[0])) out.push({ name: n.b, lead: null });
    if (n.t === 'call') n.args.forEach(visit);
    else {
      visit(n.a);
      visit(n.b);
    }
  };
  if (currency.length) visit(ast);
  return out;
}

function survey(P, X, S, lines) {
  const parsed = [];
  P.forEach((p, i) => {
    const lists = p.k === 'rel' ? split(X[i].tokens).parts : p.k === 'obj' ? (p.rel ? split(X[i].rel).parts : [X[i].expr]) : p.k === 'ask' && p.guess ? [X[i].guess] : [];
    for (const part of lists) {
      if (!part.length) continue;
      try {
        parsed.push({ ast: treeOf(part, i), line: i });
      } catch (e) {
        if (!(e instanceof ParseError)) throw e;
      }
    }
  });
  const cand = new Map();
  for (const { ast } of parsed) for (const u of unitPositions(ast)) cand.set(unitKey(u.name), u);
  const rates = parsed.flatMap(({ ast, line }) => moneyRates(ast, P[line].currency || [], lines[line]));
  const tally = skip => {
    const plain = new Map(), occ = [];
    const visit = (n, line) => {
      if (n.t === 'mul' && n.callLike) return visit(n.b, line);
      if (n.t === 'name') {
        if (skip.has(unitKey(n))) return;
        plain.set(n.key, (plain.get(n.key) || 0) + 1);
        occ.push({ key: n.key, raw: n.raw, line, s: n.s });
        return;
      }
      for (const c of children(n)) visit(c, line);
    };
    for (const { ast, line } of parsed) visit(ast, line);
    return { plain, occ };
  };
  const outside = tally(new Set([...cand.keys(), ...rates.map(u => unitKey(u.name))]));
  const other = outside.plain;
  const accepted = new Map(), shadow = [];
  for (const [k, u] of cand) {
    if (other.has(u.name.key) || S.claimed.has(u.name.key)) shadow.push(u);
    else accepted.set(k, u);
  }
  const measured = [...accepted.values()].map(u => unitEntry(u.name.raw).dim);
  for (const u of rates) {
    const dim = unitEntry(u.name.raw).dim;
    if (!other.has(u.name.key) && !S.claimed.has(u.name.key) && measured.some(d => dimEqual(d, dim))) accepted.set(unitKey(u.name), u);
  }
  const { plain, occ } = cand.size || rates.length ? tally(new Set(accepted.keys())) : outside;
  const order = (a, b) => a.name.line - b.name.line || a.name.s[0] - b.name.s[0];
  return { plain, occ, units: new Set(accepted.keys()), unitNodes: [...accepted.values()].sort(order), shadow: shadow.sort(order) };
}

const codeEnd = line => {
  const cut = line.search(/#|\/\//);
  let end = cut < 0 ? line.length : cut;
  while (end > 0 && /\s/.test(line[end - 1])) end--;
  return end;
};

export function build(text) {
  return core(text, true);
}

function core(text, hints) {
  const lines = text.split('\n'), T = tablesOf(lines), P = foldLists(lines.map((l, i) => (T.skip.has(i) ? '' : l)).map(statement), T), X = P.map(expanded), want = new Set(), ints = new Set(), guess = new Map(), defs = new Map(), cons = [], out = [], diagnostics = [], redefs = [], tol = { feas: 1e-7, whole: 1e-6, audit: 1e-6, set: 0, line: -1 }, budget = { set: 0, line: -1 };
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
  P.forEach(p => p.set && want.add(p.set.key));
  want.forEach(n => S.claimed.add(n));
  const facts = survey(P, X, S, lines);
  const known = key => facts.plain.has(key) || S.claimed.has(key);
  known.units = facts.units;
  const paid = new Map();
  known.money = (ast, line) => (P[line].currency && P[line].currency.length && !P[line].set ? applyCurrency(ast, P[line].currency, lines[line], paid) : ast);
  const note = d => { diagnostics.push(d); return d; };
  const side = (q, j, line) => {
    if (q.parts[j].length) return compile(q.parts[j], S, line, known);
    const o = j === 0 ? q.ops[0] : q.ops[j - 1];
    if (!o) throw new ParseError('E_UNFINISHED', [lines[line].length, lines[line].length]);
    throw new ParseError('E_EMPTY_SIDE', [o.from, o.to], { op: o.v, side: j === 0 ? 'before' : 'after' });
  };
  const hidden = new Set();
  const declareSet = (p, line) => {
    const { name, key, values, from, to } = p.set;
    S.slot(key, name);
    const z = values.map((_, k) => {
      const s = S.slot(key + '$' + k, key + '$' + k);
      hidden.add(s);
      ints.add(s);
      return s;
    });
    const tok = (t, v) => ({ t, v, text: String(v), raw: String(v), from, to });
    const word = k => tok('name', key + '$' + k);
    const amount = v => (v.neg ? [tok('op', '('), tok('op', '-'), tok('num', v.text), tok('op', ')')] : [tok('num', v.text)]);
    const lines = [[tok('name', name), tok('op', '='), ...values.flatMap((v, k) => [...(k ? [tok('op', '+')] : []), ...amount(v), tok('op', '*'), word(k)])], [...z.flatMap((_, k) => [...(k ? [tok('op', '+')] : []), word(k)]), tok('op', '='), tok('num', 1)], ...z.map((_, k) => [word(k), tok('op', '>='), tok('num', 0)])];
    const before = cons.length;
    for (const tokens of lines) rel(tokens, line);
    cons.slice(before).forEach(c => { c.gen = true; });
    return { k: 'decl', tag: 'in {' + values.map(v => (v.neg ? '−' : '') + v.text).join(', ') + '}' };
  };
  const rel = (tokens, line) => {
    const q = split(tokens);
    if (q.ops.length === 0) { const e = side(q, 0, line); return { k: 'val', f: e.f, ast: e.ast }; }
    if (q.ops.length === 1 && /^=+$/.test(q.ops[0].v) && single(q.parts[0])) {
      const nm = q.parts[0][0].text, key = nm.toLowerCase(), e = side(q, 1, line), s = S.slot(key, nm), at = [q.parts[0][0].from, q.parts[0][0].to];
      if (!defs.has(s) && !want.has(key)) { defs.set(s, { slot: s, f: e.f, ids: e.ids, line, span: at, ast: e.ast }); return { k: 'def', slot: s }; }
      if (want.has(key) && !e.ids.size && !guess.has(s)) { const v = e.f([]); guess.set(s, v); return { k: 'unk', slot: s, was: v }; }
      if (defs.has(s) && !want.has(key) && !(P[line].vary || []).length) redefs.push({ s, line, at, nm, first: defs.get(s).line, rhs: e.ids });
    }
    const es = q.parts.map((_, j) => side(q, j, line)), made = [];
    for (let j = 0; j < q.ops.length; j++) {
      const a = es[j], b = es[j + 1], v = q.ops[j].v, o = v.replace(/=/g, '');
      if (v === '<' || v === '>') strict = true;
      const said = k => { const l = q.parts[k], r = q.parts[k + 1]; return l.length && r.length ? lines[line].slice(l[0].from, r[r.length - 1].to).trim() : ''; };
      const part = k => { const t = q.parts[k]; const w = t.length ? lines[line].slice(t[0].from, t[t.length - 1].to).trim() : ''; return w || t.map(x => x.raw).join(' '); };
      made.push({ op: o || '=', l: a.f, r: b.f, la: a.ast, ra: b.ast, ids: new Set([...a.ids, ...b.ids]), line, s: 1, strict: v === '<' || v === '>', at: [q.ops[j].from, q.ops[j].to], txt: [part(j), part(j + 1)], said: said(j) });
    }
    cons.push(...made);
    return { k: 'con', cons: made };
  };
  const spread = (after, text) => {
    const before = core(lines.join('\n'), false);
    return after.out.some((r, k) => r.k === 'err' && r.err === text && !(before.out[k] && before.out[k].k === 'err' && before.out[k].err === text));
  };
  const reads = (i, f) => {
    if (!f || !hints) return f;
    const edits = [f, ...(f.also || [])];
    const next = lines.map((l, k) => edits.filter(ed => ed.line === k).sort((u, v) => v.from - u.from).reduce((t, ed) => t.slice(0, ed.from) + ed.insert + t.slice(ed.to), l));
    const after = core(next.join('\n'), false);
    return after.out[i].k === 'err' || spread(after, fixText) ? null : f;
  };
  let fixText = null;
  const fixFor = (e, i) => {
    fixText = diag(e.code, 0, 0, 0, e.args).message;
    const [a, b] = e.s, line = lines[i];
    if (e.code === 'E_MISSING_PAREN') return reads(i, fix('Insert )', i, a, b, ')'));
    if (e.code === 'E_EXTRA_PAREN') return reads(i, fix('Delete', i, a, b, ''));
    if (e.code === 'E_UNKNOWN_CHAR' || e.code === 'E_UNEXPECTED_TOKEN') return reads(i, fix('Delete', i, withoutGap(line, a), b, ''));
    if (e.code === 'E_JOIN_WORDS') return reads(i, fix('Join with _', i, a, b, e.args.a + '_' + e.args.b));
    if (e.code === 'E_UNKNOWN_FUNCTION') {
      const w = nearest(e.args.name, functionNames());
      if (!w) return null;
      const f = fix('Use ' + w, i, a, b, w), rest = [];
      lines.forEach((l, k) => {
        const c = l.search(/#|\/\//), part = c < 0 ? l : l.slice(0, c), re = new RegExp('(?<![\\w])' + e.args.name + '(?=\\s*\\()', 'gi');
        let x;
        while ((x = re.exec(part))) if (!(k === i && x.index === a)) rest.push({ line: k, from: x.index, to: x.index + x[0].length, insert: w });
      });
      if (rest.length) f.also = rest;
      return reads(i, f);
    }
    if (e.code === 'E_UNIT_UNKNOWN') {
      const w = nearestUnit(e.args.u);
      return w ? reads(i, fix('Use ' + w, i, a, b, w)) : null;
    }
    if (e.code === 'E_TOLERANCE_TWICE' || e.code === 'E_BUDGET_TWICE') return fix('Delete line', i, 0, line.length, '');
    if (e.code === 'E_UNFINISHED') {
      const t = trailingOperator(line, codeEnd(line));
      return t ? reads(i, fix('Delete ' + t.op, i, t.from, t.to, '')) : null;
    }
    if (e.code === 'E_FUNCTION_ARITY') {
      const r = extraArguments(line, a, b, e.args.n);
      return r ? reads(i, fix(e.args.got - e.args.n > 1 ? 'Delete the extra arguments' : 'Delete the extra argument', i, r[0], r[1], '')) : null;
    }
    if (e.code === 'E_BAD_NUMBER') return /[0-9.]e$/i.test(line.slice(a, b)) ? reads(i, fix('Delete e', i, b - 1, b, '')) : null;
    if (e.code === 'E_GUESS_NOT_NUMBER') return reads(i, fix('Delete the starting guess', i, withoutGap(line, a), b, ''));
    if (e.code === 'E_LIST_USE') return reads(i, fix('Use sum(' + e.args.name + ')', i, a, b, 'sum(' + line.slice(a, b) + ')'));
    if (e.code === 'E_DATE_INVALID') {
      const spaced = e.args.y + ' - ' + e.args.m + ' - ' + e.args.d;
      return reads(i, fix('Write as subtraction: ' + spaced, i, a, b, spaced));
    }
    if (e.code === 'E_RANGE_BAD') {
      const r = reversedRange(line.slice(a, b));
      return r ? reads(i, fix('Use ' + r, i, a, b, r)) : null;
    }
    if (e.code === 'E_TOLERANCE_RANGE' || e.code === 'E_BUDGET_RANGE') {
      const t = e.code === 'E_TOLERANCE_RANGE' ? nearestLimit(line.slice(a, b), 1e-12, 1e-3, '1e-12', '1e-3') : nearestLimit(line.slice(a, b), 1e4, 1e10, '1e4', '1e10');
      return t ? reads(i, fix('Use ' + t, i, a, b, t)) : null;
    }
    return null;
  };
  const reserved = i => {
    const line = lines[i], cut = line.search(/#|\/\//), body = cut < 0 ? line : line.slice(0, cut), re = /[A-Za-z_]\w*/g;
    let m;
    while ((m = re.exec(body))) {
      if (!RESERVED.has(m[0].toLowerCase())) continue;
      const before = core(lines.join('\n'), false);
      const holds = k => {
        const l = lines[k], c = l.search(/#|\/\//);
        return new RegExp('(?<![\\w])' + m[0] + '(?![\\w])', 'i').test(c < 0 ? l : l.slice(0, c));
      };
      const bad = k => before.out[k] && before.out[k].k === 'err' && holds(k);
      if (!bad(i)) continue;
      const edits = [];
      lines.forEach((l, k) => {
        if (!bad(k)) return;
        const c = l.search(/#|\/\//), part = c < 0 ? l : l.slice(0, c), w = new RegExp('(?<![\\w])' + m[0] + '(?![\\w])', 'gi');
        let x;
        while ((x = w.exec(part))) edits.push({ line: k, from: x.index, to: x.index + x[0].length, insert: x[0] + '_' });
      });
      const next = lines.map((l, k) => edits.filter(ed => ed.line === k).sort((u, v) => v.from - u.from).reduce((t, ed) => t.slice(0, ed.from) + ed.insert + t.slice(ed.to), l));
      const after = core(next.join('\n'), false);
      const worse = after.out[i].k === 'err' || after.out.some((r, k) => r.k === 'err' && !(before.out[k] && before.out[k].k === 'err'));
      const mine = edits.find(ed => ed.line === i && ed.from === m.index);
      if (worse || !mine) continue;
      const f = fix('Rename to ' + m[0] + '_', i, mine.from, mine.to, mine.insert);
      const rest = edits.filter(ed => ed !== mine);
      if (rest.length) f.also = rest;
      return diag('E_RESERVED_WORD', i, m.index, m.index + m[0].length, { w: m[0] }, f);
    }
    return null;
  };
  P.forEach((p, i) => {
    let R = { k: p.k };
    try {
      if (p.fail) throw p.fail;
      (p.vary || []).forEach(n => S.slot(n, n));
      if (p.k === 'int') { R = { k: 'decl', tag: 'whole' }; p.names.forEach(n => ints.add(S.slot(n, n))); }
      else if (p.set) R = declareSet(p, i);
      else if (p.k === 'vary') R = { k: 'decl', tag: 'free' };
      else if (p.k === 'ask') {
        R = { k: 'unk', slot: S.slot(p.name, p.name) };
        if (p.guess) {
          const g = X[i].guess, e = compile(g, S, i, known);
          if (e.ids.size) throw new ParseError('E_GUESS_NOT_NUMBER', spanOf(g));
          guess.set(R.slot, e.f([]));
        }
      }
      else if (p.k === 'obj') {
        if (p.rel) rel(X[i].rel, i);
        const e = compile(X[i].expr, S, i, known);
        if (obj) note(diag('W_GOAL_SUPERSEDED', obj.line, obj.span[0], obj.span[1], { n: i + 1 }, P[obj.line].rel || (P[obj.line].vary || []).length ? null : fix('Delete line', obj.line, 0, lines[obj.line].length, '')));
        obj = { sign: p.dir, f: e.f, ids: e.ids, ast: e.ast, line: i, label: p.label, span: spanOf(X[i].expr) };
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
      else if (p.k === 'budget') {
        const v = Number(p.v);
        if (budget.set) throw new ParseError('E_BUDGET_TWICE', p.span, { n: budget.line + 1 });
        if (!(v >= 1e4 && v <= 1e10)) throw new ParseError('E_BUDGET_RANGE', p.span);
        budget.set = v; budget.line = i;
        R = { k: 'decl', tag: 'budget ' + v.toLocaleString('en-US') };
      }
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      const d = (hints && reserved(i)) || diag(e.code, i, e.s[0], e.s[1], e.args, fixFor(e, i));
      note(d);
      R = errorRow(d);
    }
    out.push(R);
  });
  const stack = new Set();
  const constant = s => {
    const d = defs.get(s);
    if (!d || stack.has(s)) return false;
    stack.add(s);
    const yes = [...d.ids].every(constant);
    stack.delete(s);
    return yes;
  };
  for (const r of redefs) {
    if (constant(r.s) && [...r.rhs].every(constant)) note(diag('W_REDEFINED_AS_RULE', r.line, r.at[0], r.at[1], { name: r.nm, n: r.first + 1 }));
  }
  const order = [], st = new Map();
  const visit = s => {
    const d = defs.get(s); if (!d) return;
    const q = st.get(s); if (q === 2) return;
    if (q === 1) { defs.delete(s); cons.push({ op: '=', l: E => E[s], r: d.f, la: { t: 'var', slot: s }, ra: d.ast, ids: new Set([...d.ids, s]), line: d.line, s: 1 }); out[d.line] = { k: 'unk', slot: s }; note(diag('I_CYCLE_AS_EQUATION', d.line, d.span[0], d.span[1])); return; }
    st.set(s, 1); d.ids.forEach(visit); st.set(s, 2);
    if (defs.has(s)) order.push(d);
  };
  [...defs.keys()].forEach(visit);
  const N = S.names.length;
  let unk = S.names.map((_, s) => s).filter(s => !defs.has(s));
  unk = [...unk.filter(s => !hidden.has(s)), ...unk.filter(s => hidden.has(s))];
  const run = x => { const E = new Float64Array(N); for (let i = 0; i < unk.length; i++) E[unk[i]] = x[i]; for (const d of order) E[d.slot] = d.f(E); return E; };
  const money = new Set();
  for (const u of facts.unitNodes) {
    if (u.name.raw !== 'm' || !u.lead) continue;
    const i = u.name.line, text = lines[i], [from, to] = u.lead.s;
    const sign = (P[i].currency || []).find(c => (c.from >= from && c.to <= to) || (c.to <= from && !text.slice(c.to, from).trim()) || (c.from >= u.name.s[1] && !text.slice(u.name.s[1], c.from).trim()));
    if (!sign || money.has(i) || (out[i] && out[i].k === 'err')) continue;
    const num = text.slice(from, to).replace(/[^\d.,_eE+-]/g, ''), full = Number(num.replace(/[,_]/g, '')) * 1e6;
    const d = diag('E_MONEY_METRE', i, Math.min(sign.from, from), Math.max(sign.to, u.name.s[1]), { num, full: full.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 6 }) });
    money.add(i);
    note(d);
    out[i] = errorRow(d);
  }
  const plain = facts.unitNodes.filter(u => !money.has(u.name.line));
  const first = plain.find(u => u.lead) || plain[0];
  if (first) {
    const u = first.name, e = unitEntry(u.raw), num = first.lead ? lines[u.line].slice(first.lead.s[0], first.lead.s[1]) : '1';
    note(diag('I_UNIT_READ', u.line, u.s[0], u.s[1], { u: u.raw, name: e.name, num }, first.lead ? fix('Write ' + num + ' * ' + u.raw, u.line, first.lead.s[0], u.s[1], num + ' * ' + u.raw) : null));
  }
  for (const u of facts.shadow) note(diag('W_UNIT_SHADOWED', u.name.line, u.name.s[0], u.name.s[1], { u: u.name.raw }));
  const valSlots = new Map();
  out.forEach((r, k) => { if (r && r.k === 'val' && r.ast) valSlots.set(k, -1000 - k); });
  const withVals = new Map([...defs, ...[...valSlots].map(([k, slot]) => [slot, { ast: out[k].ast, line: k }])]);
  let found = checkUnits({ defs: withVals, cons, obj, unk }), dropped = false;
  if (found && found.error && new Set([...paid.values()].map(v => v.raw)).size === 1) {
    const bare = checkUnits({ defs: withVals, cons, obj, unk, money: false });
    if (!bare || !bare.error) {
      found = bare;
      dropped = true;
    }
  }
  P.forEach((p, i) => (p.currency || []).forEach(c => {
    if (dropped || !paid.has(c)) note(diag('W_CURRENCY_IGNORED', i, c.from, c.to, {}, fix('Delete ' + lines[i].slice(c.from, c.to), i, c.from, c.to, '')));
  }));
  let units = null;
  if (found && found.error && !money.has(found.error.line)) {
    const f = found.error;
    const right = f.code === 'E_UNIT_MISMATCH' ? facts.unitNodes.filter(u => u.name.line === f.line).pop() : null;
    const insertAt = right && right.lead && right.name.raw.length === 1 ? right : null;
    const d = diag(f.code, f.line, 0, codeEnd(lines[f.line]), f, insertAt ? fix('Insert *', f.line, insertAt.name.s[0], insertAt.name.s[0], '* ') : null);
    note(d);
    out[f.line] = errorRow(d);
  } else if (found && !found.error) {
    units = { dims: found.dims, lit: new Map([...withVals].map(([slot, d]) => [slot, d.ast.display ? d.ast.display.unit : literalUnit(d.ast)])), val: valSlots };
    for (const [slot, d] of withVals) {
      if (!d.ast.display) continue;
      const have = found.dims.get(slot), want = parseUnit(d.ast.display.unit).dim;
      if (have && dimEqual(have, want)) continue;
      const lineText = lines[d.line], at = lineText.slice(0, d.ast.display.s[0]).search(/\bto\s*$/i);
      const before = at < 0 ? '' : lineText.slice(0, at).trimEnd(), word = /(?:^|[^\w.])([A-Za-z_]\w*)$/.exec(before);
      if (word && !UNITS.has(word[1]) && !S.claimed.has(word[1].toLowerCase())) {
        const from = before.length - word[1].length, best = nearestUnit(word[1]);
        const e = diag('E_UNIT_UNKNOWN', d.line, from, before.length, { u: word[1], list: unitList() }, best ? fix('Use ' + best, d.line, from, before.length, best) : null);
        note(e);
        out[d.line] = errorRow(e);
        units = null;
        break;
      }
      const e = diag('E_UNIT_MISMATCH', d.line, 0, codeEnd(lines[d.line]), { a: have ? formatDim(have) : '', b: d.ast.display.unit });
      note(e);
      out[d.line] = errorRow(e);
      units = null;
      break;
    }
  }
  let firstDate = null;
  const spot = n => { if (n.t === 'num' && n.date && (!firstDate || n.line < firstDate.line || (n.line === firstDate.line && n.s[0] < firstDate.s[0]))) firstDate = n; };
  for (const d of defs.values()) if (d.ast) walk(d.ast, spot);
  for (const c of cons) { walk(c.la, spot); walk(c.ra, spot); }
  if (obj && obj.ast) walk(obj.ast, spot);
  for (const r of out) if (r && r.k === 'val' && r.ast) walk(r.ast, spot);
  if (firstDate) note(diag('I_DATE_READ', firstDate.line, firstDate.s[0], firstDate.s[1], { text: lines[firstDate.line].slice(firstDate.s[0], firstDate.s[1]) }));
  const holds = (c, E, strictly = false) => { const d = (c.l(E) - c.r(E)) * c.s; if (c.op === '=') return Math.abs(d) <= tol.audit; const v = c.op === '<' ? d : -d; return strictly && c.strict && !c.tightened ? v < -Math.min(tol.audit, 1e-9) : v <= tol.audit; };
  if (!unk.length && (obj || cons.length)) {
    const seen = new Set(), walk = s => { if (seen.has(s)) return; seen.add(s); const d = defs.get(s); d && d.ids.forEach(walk); };
    [...cons, ...(obj ? [obj] : [])].forEach(c => c.ids.forEach(walk));
    const cand = [...seen].filter(s => defs.has(s) && !defs.get(s).ids.size), E = run([]), broken = cons.some(c => !holds(c, E));
    if (obj || broken) {
      if (cand.length === 1) {
        const s = cand[0], d = defs.get(s), v = d.f([]);
        defs.delete(s); order.splice(order.indexOf(d), 1); guess.set(s, v); out[d.line] = { k: 'unk', slot: s, was: v }; unk = [s]; auto = S.names[s];
        const at = obj ? obj : cons.find(c => !holds(c, E)) || cons[0], end = codeEnd(lines[at.line]);
        note(diag('I_AUTO_FREE', at.line, at.span ? at.span[0] : 0, at.span ? at.span[1] : end, { name: auto }, byChanging(auto, at.line, end)));
      }
      else ask = cand.length > 1 || !!obj;
    }
  }
  if (!diagnostics.some(d => d.severity === 'error')) {
    for (const o of facts.occ) {
      if (facts.plain.get(o.key) !== 1 || S.claimed.has(o.key) || has(CONST, o.key)) continue;
      const w = nearest(o.raw, [...S.claimed].map(c => S.names[S.idx.get(c)] || c));
      if (w && o.raw.length > 2) note(diag('W_NAME_USED_ONCE', o.line, o.s[0], o.s[1], { name: o.raw }, fix('Use ' + w, o.line, o.s[0], o.s[1], w)));
    }
  }
  diagnostics.sort((a, b) => a.line - b.line || a.from - b.from);
  const unkIndex = new Map(unk.map((s, i) => [s, i]));
  let zero = null;
  const ctx = { defs, memo: new Map(), forms: new Map(), unkIndex, value: node => compileFloat(node)(zero || (zero = run(unk.map(() => 0)))) };
  const floorQ = q => (q.n >= 0n ? q.n / q.d : -((-q.n + q.d - 1n) / q.d));
  const flat = (la, ra) => {
    const L = affineExact(la, ctx);
    const Rr = affineExact(ra, ctx);
    const coef = new Map(L.coef);
    for (const [j, v] of Rr.coef) coef.set(j, coef.has(j) ? Q.sub(coef.get(j), v) : Q.neg(v));
    return { coef: new Map([...coef].filter(([, v]) => Q.sign(v) !== 0)), b: Q.sub(Rr.c0, L.c0) };
  };
  const loose = j => !ints.has(unk[j]);
  const eliminate = (row, j, pivot) => {
    const w = row.coef.get(j);
    row.coef.delete(j);
    row.b = Q.sub(row.b, Q.mul(w, pivot.b));
    for (const [m, v] of pivot.coef) {
      const next = Q.sub(row.coef.get(m) ?? Q.from(0), Q.mul(w, v));
      if (Q.sign(next) === 0) row.coef.delete(m); else row.coef.set(m, next);
    }
  };
  const substitute = (row, table) => {
    for (let again = true; again;) {
      again = false;
      for (const [j, pivot] of table) if (row.coef.has(j)) { eliminate(row, j, pivot); again = true; }
    }
    return row;
  };
  let pivots = null;
  const pivotTable = () => {
    if (pivots) return pivots;
    const table = new Map();
    for (const k of cons) {
      if (k.op !== '=') continue;
      let row;
      try { row = flat(k.la, k.ra); } catch (e) { if (e instanceof RangeError || e instanceof TypeError || /^affine form of/.test(e.message)) continue; throw e; }
      substitute(row, table);
      const j = [...row.coef.keys()].find(loose);
      if (j === undefined) continue;
      const a = row.coef.get(j);
      row.coef.delete(j);
      const pivot = { coef: new Map([...row.coef].map(([m, v]) => [m, Q.div(v, a)])), b: Q.div(row.b, a) };
      table.set(j, pivot);
    }
    pivots = table;
    return table;
  };
  const gcdB = (x, y) => { while (y) [x, y] = [y, x % y]; return x < 0n ? -x : x; };
  const tighten = c => {
    try {
      const row = substitute(flat(c.la, c.ra), pivotTable());
      const live = [...row.coef];
      if (!live.length || live.some(([j]) => loose(j))) return false;
      let D = 1n;
      for (const [, v] of live) D = D / gcdB(D, v.d) * v.d;
      const scaled = Q.mul(row.b, { n: D, d: 1n });
      const below = c.op === '<';
      const edge = below ? -floorQ(Q.neg(scaled)) - 1n : floorQ(scaled) + 1n;
      const gap = below ? Q.sub(scaled, { n: edge, d: 1n }) : Q.sub({ n: edge, d: 1n }, scaled);
      const shift = Q.toNumber(Q.div(gap, { n: D, d: 1n }));
      const Rr = affineExact(c.ra, ctx);
      const old = c.r;
      c.r = E => (below ? old(E) - shift : old(E) + shift);
      c.ra = { t: below ? 'sub' : 'add', s: c.ra.s, line: c.line, a: c.ra, b: { t: 'num', s: c.ra.s, line: c.line, v: shift, text: String(shift) } };
      const free = [...Rr.coef].some(([, v]) => Q.sign(v) !== 0);
      const stepped = Math.round((Q.toNumber(Rr.c0) + (below ? -shift : shift)) * 1e9) / 1e9;
      c.rule = c.said || c.txt[0] + ' ' + c.op + ' ' + c.txt[1];
      c.reading = c.txt[0] + (below ? ' ≤ ' : ' ≥ ') + (free ? c.txt[1] + (below ? ' - ' : ' + ') + shift : stepped);
      c.tightened = true;
      return true;
    } catch (e) {
      if (e instanceof RangeError || e instanceof TypeError || /^affine form of/.test(e.message)) return false;
      throw e;
    }
  };
  for (const c of cons) if (c.strict) note(tighten(c) ? diag('I_STRICT_INTEGER', c.line, c.at[0], c.at[1], { rule: c.rule, reading: c.reading }) : diag('I_STRICT_AS_NONSTRICT', c.line, c.at[0], c.at[1]));
  const byCons = cons.map(c => worst(classOf(c.la, ctx), classOf(c.ra, ctx))), byObj = obj ? classOf(obj.ast, ctx) : null;
  const classes = { cons: byCons, obj: byObj, sheet: worst(...byCons, byObj || 'constant') };
  const g0 = unk.map((s, i) => guess.has(s) ? guess.get(s) : 1 + .137 * i), E0 = run(g0);
  cons.forEach(c => { const m = Math.max(1, Math.abs(c.l(E0)), Math.abs(c.r(E0))); c.s = isFinite(m) ? 1 / m : 1; });
  let sf = 1; if (obj) { const v = Math.abs(obj.f(E0)); if (isFinite(v) && v > 1) sf = 1 / v; }
  return { setInts: [...ints].filter(s => hidden.has(s)), units, vis: unk.filter(s => !hidden.has(s)).length, budget: budget.set ? { value: budget.set, line: budget.line } : null, lines, tables: P.flatMap((p, line) => (p.table ? [{ line, names: p.table.names, rows: p.table.rows }] : [])), lists: P.flatMap((p, line) => (p.list ? [{ line, name: p.list.name, items: p.list.items.map(v => Q.toNumber(v)) }] : [])), out, names: S.names, idx: S.idx, unk, uset: new Set(unk), g0, ints: unk.map((s, i) => ints.has(s) ? i : -1).filter(i => i >= 0), cons, obj, run, holds, sf, ask, auto, strict, tol, diagnostics, classes, affine: node => affine(node, ctx), affineExact: node => affineExact(node, ctx), quadExact: node => quadExact(node, ctx), inexactInput: () => Boolean(ctx.exact && ctx.exact.inexact), defs: order.map(d => ({ slot: d.slot, ast: d.ast })), err: out.findIndex(r => r.k === 'err') };
}
