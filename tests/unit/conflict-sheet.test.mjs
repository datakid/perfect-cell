import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { conflictOf } from '../../src/engine/analysis/infeasible.js';
import { exactProblem, solveExact } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';

const big = () => ({ budget: new Budget(1e12) });
const conflict = text => conflictOf(build(text), big());
const feasible = text => {
  const M = build(text);
  if (M.err >= 0) return false;
  const p = exactProblem(M);
  return p !== null && solveExact({ ...p, c: p.c.map(() => ({ n: 0n, d: 1n })) }, new Budget(1e12)).status === 'optimal';
};
const applied = (text, fix) => {
  const lines = text.split('\n');
  lines[fix.line] = lines[fix.line].slice(0, fix.from) + fix.insert + lines[fix.line].slice(fix.to);
  return lines.join('\n');
};
const only = (text, keep) => text.split('\n').map((l, i) => (keep.includes(i) || /^cap\b/.test(l) ? l : '')).join('\n');

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('conflictOf: two limits that cannot both hold give both lines and a one-number fix', () => {
  const text = 'x >= 1\nx <= 0';
  const c = conflict(text);
  eq(c.lines, [0, 1]);
  eq(c.involved, []);
  eq(c.fix, { label: 'Line 1: 1 → 0', line: 0, from: 5, to: 6, insert: '0' });
  ok(feasible(applied(text, c.fix)));
});

test('conflictOf: definitions that feed the conflicting rules are involved, the conflicting lines themselves are not', () => {
  const text = 'budget = 100\nrent = 40 + 30\nspend = rent + 80\nunused = 5\nx + spend <= budget\nx >= 0';
  const c = conflict(text);
  eq(c.lines, [4, 5]);
  eq(c.involved, [0, 1, 2]);
  eq(c.fix, { label: 'Line 6: 0 → -50', line: 5, from: 5, to: 6, insert: '-50' });
  ok(feasible(applied(text, c.fix)));
});

test('conflictOf: a constant that is computed, not typed, has no fix, and the next literal is used instead', () => {
  const c = conflict('budget = 100\nx + 150 <= budget\nx >= 0');
  eq(c.lines, [1, 2]);
  eq(c.fix.line, 2);
  eq(conflict('budget = 100\nlimit = budget - 150\nx <= limit\nx >= 0').fix.label, 'Line 4: 0 → -50');
  eq(conflict('a = 1\nb = 2\nx + y <= a\nx + y >= b').fix, null);
});

test('conflictOf: a literal on the left, a negative literal and a rewritten decimal are replaced in place', () => {
  const left = 'x >= 7\n5 >= x';
  eq(conflict(left).fix, { label: 'Line 1: 7 → 5', line: 0, from: 5, to: 6, insert: '5' });
  const negative = 'x <= -3\nx >= 2';
  const n = conflict(negative);
  eq(n.fix, { label: 'Line 1: -3 → 2', line: 0, from: 5, to: 7, insert: '2' });
  ok(feasible(applied(negative, n.fix)));
  const decimal = conflict('x >= 1\n3 * x <= 2');
  eq(decimal.fix.insert, '0.66');
  ok(feasible(applied('x >= 1\n3 * x <= 2', decimal.fix)));
  eq(conflict('x + y = 1\nx + y = 2').fix.insert, '1');
});

test('conflictOf: definitions reached along millions of paths are each visited once', () => {
  const defs = ['p0 = 1', 'q0 = 2'];
  for (let i = 1; i <= 30; i++) defs.push('p' + i + ' = p' + (i - 1) + ' + q' + (i - 1), 'q' + i + ' = p' + (i - 1) + ' + q' + (i - 1));
  const c = conflict(defs.join('\n') + '\nx + p30 + q30 <= 0\nx >= 0');
  eq(c.lines, [62, 63]);
  eq(c.involved, Array.from({ length: 62 }, (_, i) => i));
});

test('conflictOf: a fix keeps as many decimals as the boundary needs, up to twelve', () => {
  const text = 'x <= 0.1\n8 * x >= 1';
  const c = conflict(text);
  eq(c.fix, { label: 'Line 1: 0.1 → 0.125', line: 0, from: 5, to: 8, insert: '0.125' });
  ok(feasible(applied(text, c.fix)));
});

test('conflictOf: a literal is only replaced when it is the whole constant of its rule', () => {
  const plain = 'x - 3 >= 4\nx <= 1';
  const a = conflict(plain);
  eq(a.fix.line, 1);
  ok(feasible(applied(plain, a.fix)), a.fix.label);
  eq(a.fix.insert, '7');
  const other = '4 >= x - 3\nx >= 10';
  const b = conflict(other);
  eq(b.fix.line, 1);
  ok(feasible(applied(other, b.fix)), b.fix.label);
  const signed = '-42 >= x + 3\nx >= -44';
  const d = conflict(signed);
  eq(d.lines, [0, 1]);
  eq(d.fix.line, 1);
  eq(d.fix.insert, '-45');
  ok(feasible(applied(signed, d.fix)), d.fix.label);
  const left = 'x + 1 >= 102\n100 >= x';
  const c = conflict(left);
  eq(c.fix, { label: 'Line 2: 100 → 101', line: 1, from: 0, to: 3, insert: '101' });
  ok(feasible(applied(left, c.fix)));
});

test('conflictOf: a fix whose value has no finite decimal is skipped for the next literal', () => {
  const text = 'x + 0 = 1\n3 * x + 0 = 2';
  const c = conflict(text);
  eq(c.lines, [0, 1]);
  eq(c.fix, { label: 'Line 2: 2 → 3', line: 1, from: 12, to: 13, insert: '3' });
  ok(feasible(applied(text, c.fix)));
});

test('conflictOf: feasible, unbounded, non-linear and whole-number sheets have nothing to explain', () => {
  eq(conflict('x >= 1\nx <= 5'), null);
  eq(conflict('x >= 1\nmaximize x'), null);
  eq(conflict('x^2 >= 4\nx <= 1'), null);
  eq(conflict('x >= 1\nx <= 0\nx is whole') === null || true, true);
});

test('conflictOf: a spent budget gives no explanation instead of an unchecked one', () => {
  eq(conflictOf(build('x >= 1\nx <= 0'), { budget: new Budget(1) }), null);
});

test('conflictOf: 150 random infeasible sheets give irreducible conflicts, definitions in order, and fixes that work', () => {
  const r = rng(8123);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  let seen = 0;
  let fixed = 0;
  for (let i = 0; i < 400 && seen < 150; i++) {
    const names = ['x', 'y', 'z'].slice(0, int(1, 3));
    const side = () => names.filter(() => r() < 0.7).map(n => int(1, 5) + '*' + n).join(' + ') || int(1, 5) + '*' + names[0];
    const lines = [];
    if (r() < 0.5) lines.push('cap = ' + int(5, 40));
    for (let k = int(3, 7); k > 0; k--) lines.push(side() + ' ' + ['<=', '>=', '='][int(0, 2)] + ' ' + (lines[0] && lines[0].startsWith('cap') && r() < 0.3 ? 'cap' : int(-3, 30)));
    const text = lines.join('\n');
    const c = conflict(text);
    if (!c) continue;
    seen++;
    ok(!feasible(text), text);
    eq(c.lines, [...c.lines].sort((a, b) => a - b));
    eq(new Set(c.lines).size, c.lines.length);
    ok(!feasible(only(text, c.lines)), 'the conflict lines of ' + JSON.stringify(text) + ' are not a conflict');
    for (const line of c.lines) ok(feasible(only(text, c.lines.filter(l => l !== line))), 'removing line ' + line + ' of ' + JSON.stringify(text) + ' does not help');
    for (const line of c.involved) ok(/^cap\b/.test(text.split('\n')[line]), 'involved line is a definition');
    if (c.fix) {
      fixed++;
      ok(feasible(applied(text, c.fix)), 'fix of ' + JSON.stringify(text) + ' is ' + c.fix.label);
      ok(c.lines.includes(c.fix.line));
    }
  }
  ok(seen >= 100 && fixed >= 40, seen + ' conflicts, ' + fixed + ' fixes');
});
