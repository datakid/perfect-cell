import { test, eq, ok } from '../lib/t.mjs';
import * as oracle from '../oracle/legacy.js';
import { readSheets } from '../../tools/snapshot.mjs';
import { loadCorpus } from '../../tools/check.mjs';
import { statement } from '../../src/engine/parse/statements.js';
import { expandPhrases, tokenText } from '../../src/engine/parse/lexer.js';

const strip = s => s.replace(/\s+/g, '');
const text = ts => strip(ts.map(tokenText).join(''));
const RELOP = /(<=|>=|=<|=>|==|=|<|>)/;

const legacyTokens = t => oracle.tok(t).map(k => (k.t === 'n' ? ['n', k.v] : k.t === 'i' ? ['i', k.v] : ['o', k.t]));
const newTokens = ts => {
  const out = [];
  for (const k of expandPhrases(ts)) {
    if (k.t === 'num') out.push(['n', k.v]);
    else if (k.t === 'name') out.push(['i', k.v]);
    else for (const c of k.v) out.push(['o', c]);
  }
  return out;
};

const BRACKET_GOAL = /^\s*(maximi[sz]e|minimi[sz]e)\s+\(/i;

export function differences(line) {
  const bad = [];
  const want = oracle.prep(line);
  const got = statement(line);
  if (BRACKET_GOAL.test(line.replace(/(#|\/\/).*$/, ''))) return got.k === 'obj' ? [] : ['a goal that starts with a bracket must be an objective, got ' + got.k];
  if (want.k !== got.k) return ['k ' + got.k + ' want ' + want.k];
  const same = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(what + ' ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)); };
  const tokenCheck = (what, ts, legacyText) => {
    same(what + ' text', text(ts), strip(legacyText));
    same(what + ' tokens', newTokens(ts), legacyTokens(legacyText));
    for (const k of ts) if (line.slice(k.from, k.to) !== k.raw || !(k.from < k.to)) bad.push(what + ' span of ' + JSON.stringify(k.raw));
  };
  if (want.k === 'tol') same('v', got.v, want.v);
  else if (want.k === 'vary') same('names', got.names, want.vary);
  else if (want.k === 'int') { same('names', got.names, want.names); same('vary', got.vary, want.vary); }
  else if (want.k === 'obj') {
    same('dir', got.dir, want.dir);
    same('vary', got.vary, want.vary);
    const q = want.t.split(RELOP);
    tokenCheck('expr', got.expr, q.length === 3 ? q[0] : want.t);
    if (q.length === 3) tokenCheck('rel', got.rel, want.t); else same('rel', got.rel, null);
  } else if (want.k === 'ask') {
    same('name', got.name, want.name);
    same('vary', got.vary, want.vary);
    if (want.g === '') same('guess', got.guess, null); else tokenCheck('guess', got.guess, want.g);
  } else if (want.k === 'rel') {
    same('vary', got.vary, want.vary);
    tokenCheck('tokens', got.tokens, want.t);
  }
  return bad;
};

const fixed = [
  'x = 2', '  y   =  3  # note', 'x is at least 3', 'x are no more than 7', 'x is between 2 and 6', 'x between 2 and 6 by changing y',
  'maximize profit by changing price', 'minimize 3x + 5y', 'max x', 'min (x)', 'maximise a - b', 'make profit as large as possible',
  'make x as small as possible', 'x as low as possible', 'price as high as possible', 'x, y are whole numbers', 'integer a, b and c',
  'x is an integer', 'whole x', 'solve for x', 'what is x?', 'find a and b', 'vary price, units', 'unknowns x y', 'x = ? 5', 'x = 5 ?', 'x ?', 'x = ?',
  'tolerance 1e-9', 'tolerance', 'Tolerance 5', 'x squared + y cubed = 36', '5 percent of price', 'tax = 5% of price', 'a divided by b = 2', 'x ≤ 5', 'a × b ÷ c − d',
  'cost = $5 * 3', '€10 plus £4', '0 <= x <= 10', 'x =< 5', 'x => 5', 'x == 4', 'x equals 4', 'x is equal to 4', 'x equal to 4', '2(x+1) = 10', '(a)(b) = 12',
  'x = 3 %', '', '   ', '# only', '// only', 'x # a # b', 'x // y', 'maximize', 'minimize ', 'x by changing', 'by changing x', 'maximize x >= 2 by changing y',
  'maximize x = 5', 'maximize 0 <= x <= 3', 'x, y by changing z', 'profit = a by varying b, c and d', 'x is', 'is x', 'x more than y', 'x less than y',
  'x above 1', 'x below 1', 'x under 1', 'x up to 9', 'x at most y and z', 'a and b', 'what are x and y ?', 'solve x', 'change price', 'adjust a b c'
];

test('statement agrees with the legacy prep on every line of every golden and corpus sheet', () => {
  const lines = new Set(fixed);
  for (const s of readSheets()) for (const l of s.text.split('\n')) lines.add(l);
  for (const c of loadCorpus()) for (const l of c.sheet.split('\n')) lines.add(l);
  ok(lines.size > 250, 'only ' + lines.size + ' lines');
  const failures = [];
  for (const l of lines) { const d = differences(l); if (d.length) failures.push(JSON.stringify(l) + ': ' + d.join('; ')); }
  eq(failures, []);
});

const words = ['x', 'y', 'z', 'price', 'a', 'b', 'profit', 'units', 'is', 'are', 'an', 'at least', 'at most', 'more than', 'less than', 'above', 'below', 'under', 'up to', 'no less than', 'not more than', 'greater than or equal to', 'less than or equal to', 'greater than', 'plus', 'minus', 'times', 'multiplied by', 'divided by', 'squared', 'cubed', 'percent', 'of', 'between', 'and', 'by changing', 'by varying', 'by adjusting', 'by', 'changing', 'varying', 'adjusting', 'maximize', 'minimise', 'max', 'min', 'make', 'as large as possible', 'as small as possible', 'as low as possible', 'integer', 'integers', 'whole', 'whole numbers', 'solve for', 'what is', 'what are', 'vary', 'find', 'unknowns', 'tolerance', 'equals', 'equal to', 'is equal to', '?', '=', '<=', '>=', '<', '>', '==', '=<', '=>', '+', '-', '*', '/', '^', '(', ')', ',', '3', '4.5', '.5', '1e-3', '2e5', '10%', '$', '€', '≤', '≥', '×', '÷', '−', '#', '//', 'note', 'x1', '_a', 'sqrt', 'min(x, y)', 'is whole', 'if'];

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('statement agrees with the legacy prep on 8000 random lines built from the phrase vocabulary', () => {
  const r = rng(20260207);
  const failures = [];
  const kinds = new Map();
  for (let i = 0; i < 8000; i++) {
    const n = 1 + Math.floor(r() * 8);
    let line = r() < 0.04 ? 'tolerance ' : r() < 0.1 ? '  ' : '';
    for (let j = 0; j < n; j++) line += words[Math.floor(r() * words.length)] + (r() < 0.15 ? '' : r() < 0.1 ? '   ' : ' ');
    if (r() < 0.05) line = line.toUpperCase();
    if (/\b(?:squared|cubed)\.\d/i.test(line)) continue;
    const d = differences(line.replace(/[$€£]/g, ''));
    kinds.set(oracle.prep(line).k, (kinds.get(oracle.prep(line).k) || 0) + 1);
    if (d.length && failures.length < 12) failures.push(JSON.stringify(line) + ': ' + d.join('; '));
  }
  eq(failures, []);
  for (const k of ['none', 'tol', 'vary', 'int', 'obj', 'ask', 'rel']) ok((kinds.get(k) || 0) >= 20, 'the generator produced only ' + (kinds.get(k) || 0) + ' lines of kind ' + k);
});

test('squared or cubed followed straight by a decimal point is no longer fused into one number', () => {
  const legacy = oracle.prep('x squared.5 = 1').t.replace(/\s+/g, '');
  eq(legacy, 'x^2.5=1');
  const tokens = expandPhrases(statement('x squared.5 = 1').tokens);
  eq(tokens.map(tokenText), ['x', '^', '2', '.5', '=', '1']);
});

test('a goal word followed by a bracket is a goal, the legacy parser read it as a plain value', () => {
  eq(oracle.prep('minimize (x - 3)^2 + (y + 1)^2').k, 'rel');
  const s = statement('minimize (x - 3)^2 + (y + 1)^2');
  eq([s.k, s.dir, s.label], ['obj', 1, '(x - 3)^2 + (y + 1)^2']);
  eq(statement('maximise (a)').dir, -1);
  eq(statement('MAXIMIZE   (a)').k, 'obj');
  eq(statement('max (x) + 1').k, 'rel');
  eq(statement('min(x, y) <= 5').k, 'rel');
  eq(statement('min x').k, 'obj');
});
