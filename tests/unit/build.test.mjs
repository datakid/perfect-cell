import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';

const codes = text => build(text).diagnostics.filter(d => d.severity === 'error').map(d => [d.code, d.line, d.from, d.to]);
const all = text => build(text).diagnostics.map(d => [d.code, d.line, d.from, d.to]);
const names = text => build(text).names;

test('build reports each error line as a diagnostic with code, line and span', () => {
  eq(codes('x = 1 +'), [['E_UNFINISHED', 0, 7, 7]]);
  eq(codes('x = (1 + 2'), [['E_MISSING_PAREN', 0, 10, 10]]);
  eq(codes('x = 1)'), [['E_EXTRA_PAREN', 0, 5, 6]]);
  eq(codes('x = 3 @ 4'), [['E_UNKNOWN_CHAR', 0, 6, 7]]);
  eq(codes('y = a b'), [['E_JOIN_WORDS', 0, 4, 7]]);
  eq(codes('y = sqrt(4, 9)'), [['E_FUNCTION_ARITY', 0, 4, 14]]);
  eq(codes('y = 1e'), [['E_BAD_NUMBER', 0, 4, 6]]);
  eq(codes('x = 1\ny = 2 +'), [['E_UNFINISHED', 1, 7, 7]]);
  eq(codes('x <= '), [['E_EMPTY_SIDE', 0, 2, 4]]);
  eq(codes('<= x').map(d => d[0]), ['E_EMPTY_SIDE']);
  eq(codes('$'), [['E_UNFINISHED', 0, 1, 1]]);
  eq(all('$'), [['W_CURRENCY_IGNORED', 0, 0, 1], ['E_UNFINISHED', 0, 1, 1]]);
  eq(codes('x = 1\n€ £ # nothing').map(d => [d[0], d[1]]), [['E_UNFINISHED', 1]]);
  eq(codes('1 <= <= 3').map(d => d[0]), ['E_EMPTY_SIDE']);
});

test('error rows keep the legacy shape and carry the diagnostic', () => {
  const m = build('x = 1\ny = (2');
  eq(m.err, 1);
  eq(m.out[1].k, 'err');
  eq(m.out[1].err, 'Missing )');
  eq(m.out[1].diag.code, 'E_MISSING_PAREN');
  eq(m.out[1].diag.severity, 'error');
  eq(m.out[1].diag.fix, { label: 'Insert )', line: 1, from: 6, to: 6, insert: ')' });
  eq(m.out[0].k, 'def');
  eq(build('x = 1').err, -1);
});

test('tolerance errors name the second line and the range rule', () => {
  eq(codes('tolerance 1e-8\ntolerance 1e-9'), [['E_TOLERANCE_TWICE', 1, 10, 14]]);
  eq(build('tolerance 1e-8\ntolerance 1e-9').out[1].err, 'Tolerance already set on line 1');
  eq(codes('x = 2\ntolerance 5'), [['E_TOLERANCE_RANGE', 1, 10, 11]]);
  eq(codes('tolerance abc')[0][0], 'E_TOLERANCE_RANGE');
  eq(codes('tolerance 1e-13')[0][0], 'E_TOLERANCE_RANGE');
  eq(build('tolerance 1e-6').tol.feas, 1e-6);
  eq(build('tolerance 1e-6').tol.audit, 10 * 1e-6);
  eq(build('x = 1\n\ntolerance 1e-6\ntolerance 1e-5').out[3].err, 'Tolerance already set on line 3');
});

test('a starting guess must be a number', () => {
  eq(codes('x = ? y + 1'), [['E_GUESS_NOT_NUMBER', 0, 6, 11]]);
  eq(build('x = ? 4\nx * x = 49').g0, [4]);
  eq(build('x = ? 2 * 3').g0, [6]);
  eq(codes('x = ? pi')[0], undefined);
});

test('names get slots in the order of first use, errors included', () => {
  eq(names('b = 1\na = b + c'), ['b', 'c', 'a']);
  eq(names('Price = 3\nprice * 2 = y'), ['Price', 'y']);
  eq(names('y = x +'), ['x']);
  eq(names('y = sqrt(z) + (w'), ['z', 'w']);
  eq(names('y = pi * e'), ['y']);
  eq(names('y = pi'), ['y']);
});

test('a name used on the left of a single relation is claimed, so pi and e can be redefined', () => {
  eq(names('pi = 3\ny = pi * 2'), ['pi', 'y']);
  eq(names('e = 2\ny = e'), ['e', 'y']);
  eq(names('x = e'), ['x']);
  const m = build('pi = 3\ny = pi * 2');
  eq(m.run([])[m.idx.get('y')], 6);
  eq(build('integer pi\npi >= 0').names, ['pi']);
});

test('goal lines keep the label of the expression part and compile relations first', () => {
  const m = build('maximize 3x + y squared by changing x');
  eq(m.obj.label, '3x + y^2');
  eq(m.obj.sign, -1);
  eq(m.obj.line, 0);
  const g = build('maximize profit >= 2\nprofit = x * 2');
  eq(g.obj.label, 'profit');
  eq(g.cons.length, 1);
  eq(g.cons[0].op, '>');
  eq(build('minimize x').obj.sign, 1);
});

test('relations become constraints with the legacy operator names and strictness', () => {
  const m = build('x <= 5\ny >= 1\nz < 3\nw > 0\n1 <= v <= 2\nu == 4\nt =< 1\ns => 2');
  eq(m.cons.map(c => c.op), ['<', '>', '<', '>', '<', '<', '<', '>']);
  eq(m.out.map(r => r.k).slice(5, 6), ['def']);
  eq(m.strict, true);
  eq(build('x <= 5').strict, false);
  eq(build('x is at least 2').cons[0].op, '>');
});

test('definitions, free names and cycles behave as before', () => {
  const m = build('a = 2\nb = a * 3\nc = ?\nc = b + 1');
  eq(m.out.map(r => r.k), ['def', 'def', 'unk', 'con']);
  const cyc = build('a = b + 1\nb = a / 2');
  eq(cyc.out.map(r => r.k), ['unk', 'def']);
  eq(cyc.cons.length, 1);
  const free = build('price = 12\nprofit = price*(20-price)\nmaximize profit');
  eq(free.auto, 'price');
  eq(free.unk.length, 1);
});

test('the model keeps the shape the solver and the page rely on', () => {
  const m = build('x + y = 10\nx - y = 2');
  for (const k of ['lines', 'out', 'names', 'idx', 'unk', 'uset', 'g0', 'ints', 'cons', 'obj', 'run', 'holds', 'sf', 'ask', 'auto', 'strict', 'tol', 'diagnostics', 'err']) ok(k in m, k);
  eq(m.lines, ['x + y = 10', 'x - y = 2']);
  eq(m.diagnostics, []);
  eq(m.names, ['x', 'y']);
  ok(m.run([6, 4]) instanceof Float64Array);
});
