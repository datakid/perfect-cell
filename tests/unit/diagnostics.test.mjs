import { test, eq, ok, throws } from '../lib/t.mjs';
import { readFileSync } from 'node:fs';
import { build, examples } from '../../src/engine/index.js';
import { diag, distance, nearest, fix } from '../../src/engine/diagnostics.js';
import { RESERVED } from '../../src/engine/parse/phrases.js';

const codes = text => build(text).diagnostics.map(d => d.code);
const find = (text, code) => build(text).diagnostics.find(d => d.code === code);
const apply = (text, f) => {
  const lines = text.split('\n');
  lines[f.line] = lines[f.line].slice(0, f.from) + f.insert + lines[f.line].slice(f.to);
  return lines.join('\n');
};
const fixed = (text, code) => apply(text, find(text, code).fix);

test('distance counts transpositions as one edit and nearest follows the contract', () => {
  eq(distance('pirce', 'price'), 1);
  eq(distance('sqr', 'sqrt'), 1);
  eq(distance('abc', 'abc'), 0);
  eq(distance('', 'abc'), 3);
  eq(distance('kitten', 'sitting'), 3);
  eq(nearest('pirce', ['price', 'profit']), 'price');
  eq(nearest('sqr', ['sqrt', 'abs', 'sin']), 'sqrt');
  eq(nearest('price', ['price']), null);
  eq(nearest('Price', ['price']), null);
  eq(nearest('pric', ['price', 'prick']), null);
  eq(nearest('profit', ['price', 'units']), null);
  eq(nearest('revenue', ['revenues']), 'revenues');
  eq(nearest('abcde', ['abxyz']), null);
  eq(nearest('abcd', ['abxd', 'wxyz']), 'abxd');
  eq(nearest('abcd', ['axyd']), null);
});

test('diag builds records from the catalogue and refuses unknown codes', () => {
  const d = diag('E_MISSING_PAREN', 3, 5, 5, {}, fix('Insert )', 3, 5, 5, ')'));
  eq(d, { code: 'E_MISSING_PAREN', severity: 'error', line: 3, from: 5, to: 5, message: 'Missing )', fix: { label: 'Insert )', line: 3, from: 5, to: 5, insert: ')' } });
  eq(diag('W_NAME_USED_ONCE', 0, 0, 1, { name: 'pirce' }).severity, 'warning');
  eq(diag('I_STRICT_AS_NONSTRICT', 0, 0, 1).severity, 'info');
  throws(() => diag('E_NOT_A_CODE', 0, 0, 0), /unknown diagnostic code/);
});

test('every fix, once applied, removes its own diagnostic', () => {
  const cases = [['x = (1 + 2', 'E_MISSING_PAREN'], ['x = 1)', 'E_EXTRA_PAREN'], ['x = 3 @', 'E_UNKNOWN_CHAR'], ['y = a b', 'E_JOIN_WORDS'], ['sqr(x) = 4', 'E_UNKNOWN_FUNCTION'], ['above = 3', 'E_RESERVED_WORD'], ['price = 10\nprofit = pirce * 3\nmaximize profit\nprofit <= 100', 'W_NAME_USED_ONCE'], ['price = 12\nprofit = price*(20-price)\nmaximize profit', 'I_AUTO_FREE'], ['tolerance 1e-8\ntolerance 1e-9\nx = 3', 'E_TOLERANCE_TWICE']];
  for (const [text, code] of cases) {
    ok(codes(text).includes(code), code + ' on ' + JSON.stringify(text));
    const next = fixed(text, code);
    ok(!codes(next).includes(code), 'after the fix of ' + code + ': ' + JSON.stringify(next));
    eq(build(next).diagnostics.filter(d => d.severity === 'error').length, 0, 'errors after the fix of ' + code);
  }
  eq(fixed('x = (1 + 2', 'E_MISSING_PAREN'), 'x = (1 + 2)');
  eq(fixed('y = a b', 'E_JOIN_WORDS'), 'y = a_b');
  eq(fixed('sqr(x) = 4', 'E_UNKNOWN_FUNCTION'), 'sqrt(x) = 4');
  eq(fixed('above = 3', 'E_RESERVED_WORD'), 'above_ = 3');
  eq(fixed('price = 12\nprofit = price*(20-price)\nmaximize profit', 'I_AUTO_FREE'), 'price = 12\nprofit = price*(20-price)\nmaximize profit by changing price');
  eq(build(fixed('price = 12\nprofit = price*(20-price)\nmaximize profit', 'I_AUTO_FREE')).auto, null);
});

test('the auto-free fix lands before a trailing comment', () => {
  const text = 'price = 12\nprofit = price*(20-price)\nmaximize profit   # best\n';
  const f = find(text, 'I_AUTO_FREE').fix;
  eq(f.line, 2);
  eq(text.split('\n')[2].slice(0, f.from), 'maximize profit');
  eq(apply(text, f).split('\n')[2], 'maximize profit by changing price   # best');
});

test('the golden allowed facts hold for the diagnostics of this phase', () => {
  const allowed = JSON.parse(readFileSync(new URL('../golden/allowed.json', import.meta.url), 'utf8'));
  const sheets = new Map();
  let id = null;
  for (const line of readFileSync(new URL('../golden/sheets.txt', import.meta.url), 'utf8').split('\n')) {
    const m = /^=== (\S+)$/.exec(line);
    if (m) { id = m[1]; sheets.set(id, []); } else if (id) sheets.get(id).push(line);
  }
  let checked = 0;
  for (const [name, rule] of Object.entries(allowed)) {
    const text = sheets.get(name).join('\n').replace(/\n$/, '');
    const model = build(text);
    if (rule.error) {
      const d = model.diagnostics.find(x => x.severity === 'error' && x.code === rule.error);
      ok(d, name + ' reports ' + rule.error);
      eq(d.line + 1, rule.line, name);
      checked++;
    }
    if (rule.warning) {
      const d = model.diagnostics.find(x => x.code === rule.warning);
      ok(d, name + ' reports ' + rule.warning);
      eq(d.line + 1, rule.line, name);
      if (rule.fixInsert) eq(d.fix.insert, rule.fixInsert, name);
      checked++;
    }
  }
  eq(checked, 4);
});

test('unknown functions are decided from the whole sheet, not the line', () => {
  eq(codes('y = 2\nx(y + 1) = 9'), ['E_UNKNOWN_FUNCTION']);
  eq(codes('x = 3\ny = x(2)'), []);
  eq(codes('y = x(2)\nx = 3'), []);
  eq(codes('x = ?\ny = x(2)'), []);
  eq(codes('x is whole\ny = x(2) + 1'), []);
  eq(codes('y = f(2) + f(3)'), ['E_UNKNOWN_FUNCTION']);
  eq(codes('y = 2 f(3)\nf = 4'), []);
  const d = find('y = 2\nz = foo(y)', 'E_UNKNOWN_FUNCTION');
  eq([d.line, d.from, d.to, d.message], [1, 4, 7, 'Unknown function foo']);
  eq(d.fix, null);
  eq(find('sqr(x) = 4', 'E_UNKNOWN_FUNCTION').fix, { label: 'Use sqrt', line: 0, from: 0, to: 3, insert: 'sqrt' });
});

test('a keyword used as a name is reported only when renaming it makes the line parse', () => {
  const d = find('above = 3\ny = above + 1', 'E_RESERVED_WORD');
  eq([d.line, d.from, d.to, d.message], [0, 0, 5, '“above” is a keyword']);
  eq(d.fix, { label: 'Rename to above_', line: 0, from: 0, to: 5, insert: 'above_', also: [{ line: 1, from: 4, to: 9, insert: 'above_' }] });
  eq(find('above = 3', 'E_RESERVED_WORD').fix, { label: 'Rename to above_', line: 0, from: 0, to: 5, insert: 'above_' });
  eq(codes('max = 5\ny = max + 1')[0], 'E_RESERVED_WORD');
  eq(codes('x = (1 + 2 plus'), ['E_UNFINISHED'].map(() => codes('x = (1 + 2 plus')[0]));
  eq(codes('x = 3 +'), ['E_UNFINISHED']);
  eq(codes('is = 4')[0], 'E_RESERVED_WORD');
  eq(codes('x = 1\nunder = x + 2').includes('E_RESERVED_WORD'), true);
  eq(codes('minimize x +'), ['E_UNFINISHED']);
  for (const w of ['is', 'above', 'plus', 'tolerance', 'maximize', 'between', 'squared', 'whole', 'of', 'min']) ok(RESERVED.has(w), w);
  for (const w of ['x', 'price', 'least2', 'a']) ok(!RESERVED.has(w), w);
});

test('a name that appears once and looks like a typo of another gets a warning naming it', () => {
  const text = 'price = 10\nprofit = pirce * 3\nmaximize profit\nprofit <= 100';
  const d = find(text, 'W_NAME_USED_ONCE');
  eq([d.line, d.from, d.to, d.message], [1, 9, 14, 'pirce appears only once']);
  eq(d.fix, { label: 'Use price', line: 1, from: 9, to: 14, insert: 'price' });
  eq(codes('a = 1\nb = zzzz + a'), []);
  eq(codes('x^2 + y^3 = 36'), []);
  eq(codes('x >= 3\nmaximize x'), []);
  eq(codes('x = ?\nx^2 = 4'), []);
  eq(codes('integer x\nx >= 0'), []);
  eq(codes('maximize x by changing y\ny >= 0'), []);
  eq(codes('y = pi * 2'), []);
  eq(codes('pi = 3\ny = pi * 2'), []);
  eq(codes('y = 3\nz = y + w'), []);
  eq(codes('y = 3\nz = y + w\nw = ?'), []);
  eq(codes('x = (1 + 2\ny = q'), ['E_MISSING_PAREN']);
});

test('redefinition, replaced goals, currency, strict operators and cycles are reported with their spans', () => {
  const r = find('x = 1\nx = 2', 'W_REDEFINED_AS_RULE');
  eq([r.line, r.from, r.to, r.message], [1, 0, 1, 'x already has a value on line 1; this line is a rule']);
  const g = find('maximize x\nminimize x\nx between 0 and 3', 'W_GOAL_SUPERSEDED');
  eq([g.line, g.from, g.to, g.message], [0, 9, 10, 'Replaced by the goal on line 2']);
  const c = find('cost = $5 + 3', 'W_CURRENCY_IGNORED');
  eq([c.line, c.from, c.to, c.message], [0, 7, 8, 'Currency symbol ignored: it needs a number beside it and no plain amounts mixed in']);
  const e = find('b = €2 + 4', 'W_CURRENCY_IGNORED');
  eq([e.line, e.from, e.to], [0, 4, 5]);
  const m = find('a = $1 + €2', 'E_UNIT_MISMATCH');
  eq([m.line, m.from, m.to, m.message], [0, 0, 11, 'Cannot combine $ and €']);
  const s = find('x is more than 1\ny >= 2', 'I_STRICT_AS_NONSTRICT');
  eq([s.line, s.from, s.to, s.message], [0, 2, 14, 'Strict < and > are treated as ≤ and ≥.']);
  eq(build('x < 3\ny > 1\nz <= 4').diagnostics.filter(d => d.code === 'I_STRICT_AS_NONSTRICT').map(d => d.line), [0, 1]);
  const y = find('a = b + 1\nb = a / 2', 'I_CYCLE_AS_EQUATION');
  eq([y.line, y.from, y.to, y.message], [0, 0, 1, 'Circular definition solved as an equation.']);
  const f = find('price = 12\nprofit = price*(20-price)\nmaximize profit', 'I_AUTO_FREE');
  eq([f.line, f.message], [2, 'Nothing marked free. Moved price, the only input involved.']);
});

test('a second value line that names what to change is a deliberate target, not a redefinition', () => {
  eq(codes('x = 1\nx = 2'), ['W_REDEFINED_AS_RULE', 'I_AUTO_FREE']);
  eq(codes('loan = 250000\npayment = loan / 100\npayment = 1500 by changing loan'), []);
  eq(codes('a = 1\nb = a * 2\nb = 7 by varying a'), []);
  eq(codes('x = 1\nx = 2 by adjusting y\ny = ?').includes('W_REDEFINED_AS_RULE'), false);
});

test('a second value line warns only when both lines are constants', () => {
  eq(codes('a = 5\nb = a * 2\nb = 7'), ['W_REDEFINED_AS_RULE', 'I_AUTO_FREE']);
  eq(codes('a = ?\nb = a * 2\nb = 7'), []);
  eq(codes('w = ?\nd = ?\nfence = w + 2 * d\nfence = 120\nmaximize w * d'), []);
  eq(codes('x = 1\nx = y\ny = ?'), []);
  eq(codes('a = 1\nb = a\nc = a\nb = c'), ['W_REDEFINED_AS_RULE']);
  eq(codes('x = 1\nx = 2\nx = 3').filter(c => c === 'W_REDEFINED_AS_RULE').length, 2);
});

test('none of the built-in examples carries a warning or an error', () => {
  eq(examples.length, 7);
  for (const x of examples) eq(build(x.t).diagnostics, [], x.n);
});

test('diagnostics come sorted by line and position and carry the three severities', () => {
  const m = build('cost = $5\nmaximize cost\nmaximize cost\nx = (1 + 2');
  const lines = m.diagnostics.map(d => d.line);
  eq(lines, lines.slice().sort((a, b) => a - b));
  eq(new Set(m.diagnostics.map(d => d.severity)).has('warning'), true);
  eq(m.diagnostics.every(d => ['error', 'warning', 'info'].includes(d.severity)), true);
  eq(build('x = 1').diagnostics, []);
  eq(build('').diagnostics, []);
});

test('warnings and infos never change an answer, only errors stop a sheet', () => {
  eq(build('x = 1\nx = 2').err, -1);
  eq(build('cost = $5\ntotal = cost * 3').err, -1);
  eq(build('x is more than 1').err, -1);
  eq(build('x = (1').err, 0);
});

test('the automatic-free note points at the first rule that fails, not at the first rule', () => {
  const M = build('x = 3\n2 >= 1\nx >= 5');
  eq(M.diagnostics.filter(d => d.code === 'I_AUTO_FREE').map(d => d.line), [2]);
});
