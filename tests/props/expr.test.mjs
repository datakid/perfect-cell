import { test, eq, ok } from '../lib/t.mjs';
import * as oracle from '../oracle/legacy.js';
import { lex, expandPhrases } from '../../src/engine/parse/lexer.js';
import { parse, ParseError } from '../../src/engine/parse/parser.js';
import { resolveNames, walk } from '../../src/engine/parse/ast.js';
import { compileFloat } from '../../src/engine/eval/float.js';
import { evaluate } from '../../src/engine/audit/evaluate.js';
import { CONST } from '../../src/engine/constants.js';

const plain = t => ({ line: t, text: t, from: [...t].map((_, i) => i), to: [...t].map((_, i) => i + 1), group: [...t].map(() => 0) });

function makeS() {
  const idx = new Map(), names = [];
  return { claimed: new Set(), names, slot(n, raw) { let i = idx.get(n); if (i === undefined) { i = names.length; idx.set(n, i); names.push(raw); } return i; } };
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ['x', 'y', 'z', 'price', 'pi', 'e', 'a_1', 'sqrt', 'Min'];
const FUNCS = ['sqrt', 'abs', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'exp', 'min', 'max', 'round', 'floor', 'ceil', 'sign', 'SQRT', 'Max'];
const NUMS = ['0', '1', '2', '3', '10', '4.50', '.5', '5.', '1e3', '2E-2', '0.001', '123456.789', '7e0', '1e+2'];
const VALUES = [0, -0, 1, -1, 2.5, -3.25, 1e-3, 1e5, 7, 0.1, -1e-9, 33.3, Infinity, NaN];

function expr(r, depth) {
  const pick = a => a[Math.floor(r() * a.length)];
  const sp = () => (r() < 0.6 ? ' ' : r() < 0.5 ? '' : '  ');
  if (depth <= 0 || r() < 0.2) return r() < 0.5 ? pick(NUMS) : pick(NAMES);
  const k = r();
  if (k < 0.34) return expr(r, depth - 1) + sp() + pick(['+', '-', '*', '/', '^']) + sp() + expr(r, depth - 1);
  if (k < 0.42) return '-' + expr(r, depth - 1);
  if (k < 0.48) return '+' + expr(r, depth - 1);
  if (k < 0.58) return '(' + expr(r, depth - 1) + ')';
  if (k < 0.64) return expr(r, depth - 1) + '%';
  if (k < 0.78) {
    const f = pick(FUNCS), n = r() < 0.75 ? 1 : 2 + Math.floor(r() * 3);
    return f + (r() < 0.15 ? ' ' : '') + '(' + Array.from({ length: n }, () => expr(r, depth - 1)).join(r() < 0.5 ? ', ' : ',') + ')';
  }
  if (k < 0.86) return pick(NUMS) + pick(['', ' ']) + pick(NAMES);
  if (k < 0.92) return pick(NUMS) + pick(['', ' ']) + '(' + expr(r, depth - 1) + ')';
  if (k < 0.96) return '(' + expr(r, depth - 1) + ')' + pick(['', ' ']) + pick(NAMES);
  return '(' + expr(r, depth - 1) + ')' + pick(['', ' ']) + pick(NUMS);
}

function mangle(r, s) {
  const junk = ['@', ')', '(', ',', '%', '^', '*', '..', '1.2.3', '=', '<', '#', ' ', 'x', '7', 'e', '$'];
  const n = 1 + Math.floor(r() * 2);
  let out = s;
  for (let i = 0; i < n; i++) {
    const at = Math.floor(r() * (out.length + 1));
    if (r() < 0.5) out = out.slice(0, at) + junk[Math.floor(r() * junk.length)] + out.slice(at);
    else out = out.slice(0, at) + out.slice(at + 1 + Math.floor(r() * 2));
  }
  return out;
}

function legacy(text) {
  const S = makeS();
  try {
    const c = oracle.compile(text, S);
    return { ok: true, f: c.f, ids: c.ids, S };
  } catch (e) {
    return { ok: false, message: e.message };
  }
}

function modern(text) {
  const S = makeS();
  try {
    const ast = parse(expandPhrases(lex(plain(text))), 0);
    const ids = new Set();
    const tree = resolveNames(ast, n => {
      if (!S.claimed.has(n.key) && Object.prototype.hasOwnProperty.call(CONST, n.key)) return { t: 'konst', s: n.s, line: 0, key: n.key };
      const slot = S.slot(n.key, n.raw);
      ids.add(slot);
      return { t: 'var', s: n.s, line: 0, slot };
    });
    return { ok: true, f: compileFloat(tree), g: E => evaluate(tree, E), ids, S, ast };
  } catch (e) {
    if (!(e instanceof ParseError)) throw e;
    return { ok: false, code: e.code, error: e };
  }
}

const family = message => {
  if (message === 'unfinished') return ['E_UNFINISHED'];
  if (message === 'missing )') return ['E_MISSING_PAREN'];
  if (message.startsWith('join words')) return ['E_JOIN_WORDS'];
  if (message === 'unexpected “)”') return ['E_EXTRA_PAREN'];
  if (message.startsWith('unexpected')) return ['E_UNEXPECTED_TOKEN', 'E_UNKNOWN_CHAR', 'E_BAD_NUMBER'];
  return ['?' + message];
};

const intended = m => m.code === 'E_FUNCTION_ARITY' || (m.code === 'E_BAD_NUMBER' && m.error.args.why === 'exponent');

function compare(text, stats) {
  const a = legacy(text), b = modern(text);
  if (a.ok && !b.ok) {
    if (intended(b)) { stats[b.code] = (stats[b.code] || 0) + 1; return null; }
    return 'legacy accepts, new rejects with ' + b.code;
  }
  if (!a.ok && b.ok) return 'legacy rejects (' + a.message + '), new accepts';
  if (!a.ok) {
    stats.rejected++;
    if (intended(b)) return null;
    return family(a.message).includes(b.code) ? null : 'error ' + b.code + ' not in ' + family(a.message).join('|') + ' for ' + a.message;
  }
  stats.accepted++;
  eq([...b.ids].sort(), [...a.ids].sort(), 'ids of ' + text);
  eq(b.S.names, a.S.names, 'names of ' + text);
  const n = a.S.names.length;
  for (let v = 0; v < 5; v++) {
    const E = Array.from({ length: n }, (_, i) => VALUES[(v * 3 + i * 5 + text.length) % VALUES.length]);
    const x = a.f(E.slice()), y = b.f(E.slice());
    if (!Object.is(x, y)) return 'value differs at E=' + JSON.stringify(E) + ': legacy ' + x + ' new ' + y;
    const z = b.g(E.slice());
    if (!Object.is(x, z)) return 'audit evaluator differs at E=' + JSON.stringify(E) + ': legacy ' + x + ' audit ' + z;
  }
  return null;
}

test('P-expr: 4000 random expressions are accepted or rejected as legacy and evaluate bit for bit', () => {
  const r = rng(0xC0FFEE);
  const stats = { accepted: 0, rejected: 0 };
  const failures = [];
  for (let i = 0; i < 4000; i++) {
    let text = expr(r, 1 + Math.floor(r() * 5));
    if (r() < 0.3) text = mangle(r, text);
    const d = compare(text, stats);
    if (d && failures.length < 10) failures.push(JSON.stringify(text) + ': ' + d);
  }
  eq(failures, []);
  ok(stats.accepted > 1500, 'accepted only ' + stats.accepted);
  ok(stats.rejected > 400, 'rejected only ' + stats.rejected);
  ok(stats.E_FUNCTION_ARITY > 20, 'arity cases ' + stats.E_FUNCTION_ARITY);
  ok(stats.E_BAD_NUMBER > 5, 'bad number cases ' + stats.E_BAD_NUMBER);
});

test('P-expr: every rule of every golden and corpus sheet evaluates bit for bit at five points', async () => {
  const { readSheets } = await import('../../tools/snapshot.mjs');
  const { loadCorpus } = await import('../../tools/check.mjs');
  const { statement } = await import('../../src/engine/parse/statements.js');
  const lines = new Set();
  for (const s of readSheets()) for (const l of s.text.split('\n')) lines.add(l);
  for (const c of loadCorpus()) for (const l of c.sheet.split('\n')) lines.add(l);
  const stats = { accepted: 0, rejected: 0 };
  let checked = 0;
  const failures = [];
  for (const line of lines) {
    const st = statement(line);
    const lists = [st.tokens, st.expr, st.guess].filter(Boolean);
    const want = oracle.prep(line);
    const texts = [];
    if (want.k === 'rel') texts.push(want.t.split(/(<=|>=|=<|=>|==|=|<|>)/).filter((_, i) => i % 2 === 0));
    if (want.k === 'obj') texts.push([want.t.split(/(<=|>=|=<|=>|==|=|<|>)/)[0]]);
    for (const group of texts) for (const piece of group) {
      if (!piece.trim()) continue;
      checked++;
      const d = compare(piece, stats);
      if (d && failures.length < 10) failures.push(JSON.stringify(piece) + ': ' + d);
    }
    ok(lists.length >= 0);
  }
  eq(failures, []);
  ok(checked > 200, 'checked only ' + checked);
});
