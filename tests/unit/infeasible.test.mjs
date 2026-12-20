import { test, eq, ok, throws } from '../lib/t.mjs';
import { build as buildSheet, solve as solveSheet } from '../../src/engine/index.js';
import { explainInfeasible, suggestFixes, niceValue, MAX_SOLVES } from '../../src/engine/analysis/infeasible.js';
import { fromFloats, solveExact, verifyFeasible } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { solveByVertices } from '../reference/vertex.mjs';

const INF = Infinity;
const row = (a, op, b) => ({ a, op, b });
const lpf = (n, rows, lo = Array(n).fill(-INF), hi = Array(n).fill(INF)) => ({ n, rows, lo, hi, c: Array(n).fill(0) });
const build = (n, rows, lo, hi) => fromFloats(lpf(n, rows, lo, hi));
const big = () => ({ budget: new Budget(1e12) });
const qs = a => a.map(Q.toString);

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('niceValue: rounds away from the old value to the shortest decimal that stays within a tenth of the change', () => {
  eq(Q.toString(niceValue(Q.from(400), Q.fromDecimal('425.25'))), '426');
  eq(Q.toString(niceValue(Q.from(400), Q.fromDecimal('400.0004'))), '1000001/2500');
  eq(Q.toString(niceValue(Q.from(10), Q.fromDecimal('7.31'))), '73/10');
  eq(Q.toString(niceValue(Q.from(3), Q.from(5))), '5');
  eq(Q.toString(niceValue(Q.from(0), Q.ratio(10n, 11n))), '1');
  eq(Q.toString(niceValue(Q.from(0), Q.ratio(1n, 3n))), '17/50');
  eq(Q.toString(niceValue(Q.from(0), Q.ratio(-1n, 3n))), '-17/50');
  eq(Q.toString(niceValue(Q.from(-5), Q.fromDecimal('-12.34'))), '-13');
  eq(Q.toString(niceValue(Q.from(0), Q.ratio(3n, 10n ** 20n))), '3/100000000000000000000');
  eq(Q.toString(niceValue(Q.from(1), Q.ratio(1n, 10n ** 20n))), '0');
});

test('niceValue: never rounds back toward the old value', () => {
  for (const [from, to] of [[400, 425.25], [400, 374.75], [0, 7.77], [0, -7.77], [10, 10.0001], [10, 9.9999]]) {
    const n = niceValue(Q.from(from), Q.fromDecimal(String(to)));
    const dir = Math.sign(to - from);
    ok(dir * (Q.toNumber(n) - to) >= -1e-12, from + ' to ' + to + ' gave ' + Q.toString(n));
  }
});

test('explainInfeasible: two lines that cannot both hold, and a bystander line', () => {
  const p = build(2, [row([1, 0], '>=', 5), row([1, 0], '<=', 3), row([0, 1], '<=', 10)]);
  const r = explainInfeasible(p, { rows: [1, 2, 3] }, big());
  eq(r.lines, [1, 2]);
  eq(r.rows, [0, 1]);
  eq(r.bounds, []);
  eq(r.solves, 7);
});

test('explainInfeasible: the objective is ignored, so an unbounded goal does not hide the conflict', () => {
  const p = { ...build(2, [row([1, 0], '>=', 5), row([1, 0], '<=', 3), row([0, 1], '<=', 10)]), c: [Q.from(-1), Q.from(-1)] };
  const r = explainInfeasible(p, { rows: [1, 2, 3] }, big());
  eq(r.lines, [1, 2]);
  eq(r.solves, 7);
});

test('explainInfeasible: owners may be missing or sparse', () => {
  const p = build(2, [row([1, 0], '>=', 5), row([1, 0], '<=', 3)], [-INF, -INF], [INF, INF]);
  eq(explainInfeasible(p, { rows: [1, 2], lo: [undefined] }, big()).lines, [1, 2]);
  eq(explainInfeasible(p, { rows: [1, 2], hi: [null, undefined] }, big()).lines, [1, 2]);
  const q0 = build(2, [row([0, 1], '<=', 3)], [-INF, 5], [INF, INF]);
  eq(explainInfeasible(q0, { rows: [4], lo: [undefined, 6] }, big()).lines, [4, 6]);
});

test('explainInfeasible: when several conflicts exist it settles on the one with the highest lines', () => {
  const p = build(1, [row([1], '>=', 5), row([1], '>=', 6), row([1], '<=', 3)]);
  eq(explainInfeasible(p, { rows: [1, 2, 3] }, big()).lines, [2, 3]);
});

test('explainInfeasible: the Farkas support keeps the number of re-solves small when many lines are harmless', () => {
  const rows = [row([1, 0], '>=', 5), row([1, 0], '<=', 3), ...Array.from({ length: 12 }, (_, k) => row([0, 1], '<=', 10 + k))];
  const p = build(2, rows);
  const r = explainInfeasible(p, { rows: rows.map((_, k) => k + 1) }, big());
  eq(r.lines, [1, 2]);
  eq(r.solves, 7);
});

test('explainInfeasible: the two rows of one chained limit belong to one line', () => {
  const p = build(1, [row([1], '>=', 3), row([1], '<=', 2), row([1], '<=', 50)]);
  const r = explainInfeasible(p, { rows: [4, 4, 9] }, big());
  eq(r.lines, [4]);
  eq(r.rows, [0, 1]);
});

test('explainInfeasible: bounds are owned by lines and unowned bounds are never blamed', () => {
  const p = build(1, [row([1], '<=', 3)], [5], [INF]);
  const owned = explainInfeasible(p, { rows: [8], lo: [7], hi: [null] }, big());
  eq(owned.lines, [7, 8]);
  eq(owned.bounds, [{ var: 0, side: 'lo' }]);
  eq(owned.rows, [0]);
  eq(owned.solves, 7);
  const unowned = explainInfeasible(p, { rows: [8], lo: [null], hi: [null] }, big());
  eq(unowned.lines, [8]);
  eq(unowned.bounds, []);
});

test('explainInfeasible: crossed bounds blame the lines that own them', () => {
  const p = build(2, [row([0, 1], '<=', 9)], [0, 5], [10, 4]);
  const r = explainInfeasible(p, { rows: [1], lo: [null, 2], hi: [null, 3] }, big());
  eq(r.lines, [2, 3]);
  eq(r.bounds, [{ var: 1, side: 'lo' }, { var: 1, side: 'hi' }]);
  eq(r.rows, []);
  eq(r.solves, 7);
});

test('explainInfeasible: upper and lower bounds of several variables blame exactly the lines that own the binding ones', () => {
  const upper = build(2, [row([1, 1], '>=', 10), row([1, 0], '<=', 50)], [0, 0], [3, 4]);
  const a = explainInfeasible(upper, { rows: [1, 4], lo: [null, null], hi: [2, 3] }, big());
  eq([a.lines, a.solves], [[1, 2, 3], 9]);
  eq(a.bounds, [{ var: 0, side: 'hi' }, { var: 1, side: 'hi' }]);
  const lower = build(2, [row([1, 1], '<=', -1), row([1, 0], '<=', 50)], [0, 0], [3, 4]);
  const b = explainInfeasible(lower, { rows: [1, 4], lo: [2, 3], hi: [null, null] }, big());
  eq([b.lines, b.solves], [[1, 2, 3], 9]);
  eq(b.bounds, [{ var: 0, side: 'lo' }, { var: 1, side: 'lo' }]);
  const cap = build(1, [row([1], '>=', 5), row([1], '>=', -50)], [-INF], [3]);
  const c = explainInfeasible(cap, { rows: [8, 9], lo: [null], hi: [6] }, big());
  eq([c.lines, c.solves], [[6, 8], 7]);
});

test('explainInfeasible: a three-way conflict where every pair is fine', () => {
  const p = build(2, [row([1, 1], '>=', 10), row([1, 0], '<=', 3), row([0, 1], '<=', 3), row([1, -1], '<=', 100)]);
  const r = explainInfeasible(p, { rows: [1, 2, 3, 4] }, big());
  eq(r.lines, [1, 2, 3]);
  eq(r.solves, 9);
});

test('explainInfeasible: a feasible problem, a limit and a spent budget all give null', () => {
  const feasible = build(1, [row([1], '>=', 1), row([1], '<=', 3)]);
  eq(explainInfeasible(feasible, { rows: [1, 2] }, big()), null);
  const bad = build(1, [row([1], '>=', 5), row([1], '<=', 3)]);
  eq(explainInfeasible(bad, { rows: [1, 2] }, { budget: new Budget(0) }), null);
  eq(explainInfeasible(bad, { rows: [1, 2] }, { budget: new Budget(1e12), maxSolves: 0 }), null);
  eq(explainInfeasible(bad, { rows: [1, 2] }, { budget: new Budget(1e12), maxSolves: 3 }), null);
  ok(explainInfeasible(bad, { rows: [1, 2] }, { budget: new Budget(1e12), maxSolves: 20 }) !== null);
  eq(MAX_SOLVES, 60);
  throws(() => explainInfeasible(bad, { rows: [1, 2] }, {}), /budget/);
});

test('explainInfeasible: the problem object is not changed', () => {
  const p = build(2, [row([1, 0], '>=', 5), row([1, 0], '<=', 3), row([0, 1], '<=', 10)]);
  const before = JSON.stringify(p, (k, v) => (typeof v === 'bigint' ? String(v) : v));
  explainInfeasible(p, { rows: [1, 2, 3] }, big());
  eq(JSON.stringify(p, (k, v) => (typeof v === 'bigint' ? String(v) : v)), before);
});

function randomInfeasible(r) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const n = int(1, 3);
  const m = int(2, 6);
  const lines = int(2, 5);
  const rows = Array.from({ length: m }, () => row(Array.from({ length: n }, () => (r() < 0.3 ? 0 : int(-4, 4))), ['<=', '>=', '='][r() < 0.15 ? 2 : r() < 0.5 ? 0 : 1], int(-10, 10)));
  const lo = Array.from({ length: n }, () => (r() < 0.6 ? int(-5, 0) : -INF));
  const hi = Array.from({ length: n }, (_, j) => (r() < 0.6 ? (lo[j] === -INF ? 0 : lo[j]) + int(0, 8) : INF));
  const owners = { rows: rows.map(() => int(1, lines)), lo: lo.map(() => (r() < 0.5 ? null : int(1, lines))), hi: hi.map(() => (r() < 0.5 ? null : int(1, lines))) };
  return { n, rows, lo, hi, owners };
}

function reference(p, kept) {
  const keep = l => l === null || kept.has(l);
  const sub = { n: p.n, rows: p.rows.filter((_, i) => keep(p.owners.rows[i])), lo: p.lo.map((v, j) => (keep(p.owners.lo[j]) ? v : -INF)), hi: p.hi.map((v, j) => (keep(p.owners.hi[j]) ? v : INF)), c: Array(p.n).fill(0) };
  return solveByVertices(sub).status;
}

test('explainInfeasible: 300 random infeasible problems give conflicts that independent vertex enumeration confirms are irreducible', () => {
  const r = rng(321);
  let explained = 0;
  for (let i = 0; i < 300; i++) {
    const p = randomInfeasible(r);
    const all = new Set([...p.owners.rows, ...p.owners.lo, ...p.owners.hi].filter(l => l !== null));
    if (reference(p, all) !== 'infeasible') continue;
    const res = explainInfeasible(fromFloats({ ...p, c: Array(p.n).fill(0) }), p.owners, big());
    ok(res !== null, 'case ' + i + ' produced no conflict');
    explained++;
    const kept = new Set(res.lines);
    eq(reference(p, kept), 'infeasible', 'case ' + i + ' conflict is infeasible');
    for (const line of res.lines) {
      const less = new Set(kept);
      less.delete(line);
      eq(reference(p, less), 'optimal', 'case ' + i + ' without line ' + line);
    }
    eq(res.rows, p.rows.map((_, k) => k).filter(k => kept.has(p.owners.rows[k])));
  }
  ok(explained > 100, 'explained ' + explained);
});

test('suggestFixes: the cheapest single constant is first and every suggestion makes the whole problem feasible', () => {
  const p = build(2, [row([1, 0], '>=', 5), row([1, 0], '<=', 3), row([0, 1], '<=', 10)]);
  const owners = { rows: [1, 2, 3] };
  const conflict = explainInfeasible(p, owners, big());
  const fixes = suggestFixes(p, owners, conflict, big());
  eq(fixes.map(f => [f.kind, f.row, f.line, Q.toString(f.from), Q.toString(f.to), Q.toString(f.value)]), [['row', 0, 1, '5', '3', '3'], ['row', 1, 2, '3', '5', '5']]);
  ok(fixes[0].change < fixes[1].change);
  for (const f of fixes) {
    const changed = { ...p, rows: p.rows.map((r, i) => (i === f.row ? { ...r, b: f.value } : r)) };
    eq(solveExact(changed, new Budget(1e12)).status, 'optimal');
  }
});

test('suggestFixes: a rounded value is offered when it still works, the exact boundary otherwise', () => {
  const p = { n: 2, rows: [{ a: [Q.from(1), Q.from(1)], op: '>=', b: Q.fromDecimal('425.25') }, { a: [Q.from(1), Q.from(0)], op: '<=', b: Q.from(200) }, { a: [Q.from(0), Q.from(1)], op: '<=', b: Q.from(200) }], lo: [Q.from(0), Q.from(0)], hi: [null, null], c: [Q.from(0), Q.from(0)] };
  const owners = { rows: [1, 2, 3] };
  const conflict = explainInfeasible(p, owners, big());
  eq(conflict.lines, [1, 2, 3]);
  const fixes = suggestFixes(p, owners, conflict, big());
  const first = fixes[0];
  eq([first.row, Q.toString(first.from), Q.toString(first.to), Q.toString(first.value)], [0, '1701/4', '400', '400']);
  const second = fixes.find(f => f.row === 1);
  eq([Q.toString(second.from), Q.toString(second.to), Q.toString(second.value)], ['200', '901/4', '226']);
  for (const f of fixes) {
    const changed = { ...p, rows: p.rows.map((r, i) => (i === f.row ? { ...r, b: f.value } : r)) };
    eq(solveExact(changed, new Budget(1e12)).status, 'optimal');
  }
});

test('suggestFixes: equalities move to the nearest end of what the other rules allow, and bounds can be moved too', () => {
  const eqp = build(1, [row([1], '=', 7), row([1], '<=', 3)]);
  const conflict = explainInfeasible(eqp, { rows: [1, 2] }, big());
  const fixes = suggestFixes(eqp, { rows: [1, 2] }, conflict, big());
  const eqFix = fixes.find(f => f.row === 0);
  eq([Q.toString(eqFix.from), Q.toString(eqFix.to)], ['7', '3']);
  const bp = build(1, [row([1], '<=', 3)], [5], [INF]);
  const owners = { rows: [8], lo: [7], hi: [null] };
  const bc = explainInfeasible(bp, owners, big());
  const bf = suggestFixes(bp, owners, bc, big());
  const lo = bf.find(f => f.kind === 'bound');
  eq([lo.var, lo.side, lo.line, Q.toString(lo.from), Q.toString(lo.to)], [0, 'lo', 7, '5', '3']);
  const upper = build(1, [row([1], '>=', 5)], [-INF], [3]);
  const uo = { rows: [8], lo: [null], hi: [6] };
  const uf = suggestFixes(upper, uo, explainInfeasible(upper, uo, big()), big());
  const hi = uf.find(f => f.kind === 'bound');
  eq([hi.var, hi.side, hi.line, Q.toString(hi.from), Q.toString(hi.to)], [0, 'hi', 6, '3', '5']);
});

test('suggestFixes: no single constant fixes a problem with two separate conflicts', () => {
  const p = build(2, [row([1, 0], '>=', 5), row([1, 0], '<=', 3), row([0, 1], '>=', 9), row([0, 1], '<=', 1)]);
  const owners = { rows: [1, 2, 3, 4] };
  const conflict = explainInfeasible(p, owners, big());
  eq(conflict.lines.length, 2);
  eq(suggestFixes(p, owners, conflict, big()), []);
});

test('suggestFixes: each row costs one probe and one check, equalities may need a second probe', () => {
  const p = build(1, [row([1], '>=', 5), row([1], '<=', 3)]);
  const owners = { rows: [1, 2] };
  const conflict = explainInfeasible(p, owners, big());
  eq(suggestFixes(p, owners, conflict, { budget: new Budget(1e12), maxSolves: 2 }).length, 1);
  eq(suggestFixes(p, owners, conflict, { budget: new Budget(1e12), maxSolves: 3 }).length, 1);
  eq(suggestFixes(p, owners, conflict, { budget: new Budget(1e12), maxSolves: 4 }).length, 2);
  const e = build(1, [row([1], '=', 7), row([1], '<=', 3)]);
  const ec = explainInfeasible(e, owners, big());
  eq(suggestFixes(e, owners, ec, { budget: new Budget(1e12), maxSolves: 3 }).length, 1);
  eq(suggestFixes(e, owners, ec, { budget: new Budget(1e12), maxSolves: 2 }).length, 0);
  const g = build(1, [row([1], '=', 1), row([1], '>=', 5)]);
  const gc = explainInfeasible(g, owners, big());
  eq(suggestFixes(g, owners, gc, { budget: new Budget(1e12), maxSolves: 4 }).length, 2);
  eq(suggestFixes(g, owners, gc, { budget: new Budget(1e12), maxSolves: 3 }).length, 1);
});

test('suggestFixes: equal changes are ordered by line number', () => {
  const p = build(1, [row([1], '>=', 1), row([1], '<=', 0)]);
  const owners = { rows: [5, 4] };
  const fixes = suggestFixes(p, owners, explainInfeasible(p, owners, big()), big());
  eq(fixes.map(f => [f.row, f.line, f.change]), [[1, 4, 1], [0, 5, 1]]);
});

test('suggestFixes: a spent budget gives no suggestions rather than unchecked ones', () => {
  const p = build(1, [row([1], '>=', 5), row([1], '<=', 3)]);
  const conflict = explainInfeasible(p, { rows: [1, 2] }, big());
  eq(suggestFixes(p, { rows: [1, 2] }, conflict, { budget: new Budget(0) }), []);
  eq(suggestFixes(p, { rows: [1, 2] }, conflict, { budget: new Budget(1e12), maxSolves: 1 }), []);
});

test('suggestFixes: every suggestion of 200 random conflicts, checked by vertex enumeration, makes the problem feasible', () => {
  const r = rng(654);
  let checked = 0;
  for (let i = 0; i < 200; i++) {
    const p = randomInfeasible(r);
    const all = new Set([...p.owners.rows, ...p.owners.lo, ...p.owners.hi].filter(l => l !== null));
    if (reference(p, all) !== 'infeasible') continue;
    const exact = fromFloats({ ...p, c: Array(p.n).fill(0) });
    const conflict = explainInfeasible(exact, p.owners, big());
    for (const f of suggestFixes(exact, p.owners, conflict, big())) {
      if (f.kind !== 'row') continue;
      const rows = p.rows.map((row0, k) => (k === f.row ? { ...row0, b: Q.toString(f.value) } : row0));
      eq(solveByVertices({ n: p.n, rows, lo: p.lo, hi: p.hi, c: Array(p.n).fill(0) }).status, 'optimal', 'case ' + i + ' row ' + f.row);
      checked++;
    }
  }
  ok(checked > 30, 'checked ' + checked);
});

test('verifyFeasible agrees that a fixed problem has a point', () => {
  const p = build(1, [row([1], '>=', 5), row([1], '<=', 3)]);
  const f = suggestFixes(p, { rows: [1, 2] }, explainInfeasible(p, { rows: [1, 2] }, big()), big())[0];
  const fixed = { ...p, rows: p.rows.map((r, i) => (i === f.row ? { ...r, b: f.value } : r)) };
  const r = solveExact({ ...fixed, c: [Q.from(1)] }, new Budget(1e12));
  eq(r.status, 'optimal');
  ok(verifyFeasible(fixed, r.x));
  eq(qs(r.x), ['3']);
});

test('a linear sheet proven infeasible does not retry the numeric search with exact derivatives', () => {
  const names = Array.from({ length: 12 }, (_, i) => 'x' + (i + 1));
  const lines = ['maximize ' + names.map((n, i) => (i + 1) + ' ' + n).join(' + '), names.join(' + ') + ' <= 5', names.join(' + ') + ' >= 7'];
  for (let i = 0; i < 11; i++) lines.push(names[i] + ' + ' + names[i + 1] + ' <= 1.5');
  for (const n of names) lines.push(n + ' between 0 and 1');
  const r = solveSheet(buildSheet(lines.join('\n')));
  eq(r.status, 'infeasible');
  eq(r.work < 2600000, true);
});
