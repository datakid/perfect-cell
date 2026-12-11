import { test, eq, ok, near } from '../lib/t.mjs';
import { rng, FAMILIES, randomSparse, cover, transport, planning, blend, degenerate } from '../gen/lp.mjs';
import { solveLP } from '../../src/engine/solvers/lp/interface.js';

const shape = (p, n, m) => {
  eq(p.n, n);
  eq(p.rows.length, m);
  eq(p.lo.length, n);
  eq(p.hi.length, n);
  eq(p.c.length, n);
  ok(p.rows.every(r => r.a.length === n && ['<=', '>=', '='].includes(r.op) && Number.isFinite(r.b)));
  ok(p.c.every(Number.isFinite));
};

test('rng: seeded, repeatable, in [0, 1) and different for different seeds', () => {
  const a = rng(7);
  const b = rng(7);
  const xs = Array.from({ length: 100 }, a);
  eq(xs, Array.from({ length: 100 }, b));
  ok(xs.every(v => v >= 0 && v < 1));
  ok(new Set(xs).size > 95);
  ok(rng(8)() !== rng(7)());
});

test('generators: the same seed gives the same problem and another seed another one', () => {
  for (const [name, args] of [['randomSparse', [20, 30, 4]], ['cover', [20, 30, 3]], ['transport', [4, 5]], ['planning', [6, 3]], ['blend', [10, 12]], ['degenerate', [10, 20]]]) {
    const make = seed => FAMILIES[name](seed, ...args);
    eq(make(3), make(3), name);
    ok(JSON.stringify(make(3)) !== JSON.stringify(make(4)), name);
  }
});

test('generators: sizes match the arguments', () => {
  shape(randomSparse(1, 20, 30, 4), 20, 30);
  shape(cover(1, 20, 30, 3), 20, 30);
  shape(transport(1, 4, 5), 20, 9);
  shape(planning(1, 6, 3), 36, 24);
  shape(blend(1, 10, 12), 10, 12);
  shape(degenerate(1, 10, 20), 10, 20);
});

test('generators: sparse families respect the number of entries per row', () => {
  for (const r of randomSparse(2, 40, 50, 3).rows) ok(r.a.filter(v => v !== 0).length <= 3);
  for (const r of cover(2, 40, 50, 4).rows) ok(r.a.filter(v => v !== 0).length <= 4);
  for (const r of transport(2, 5, 6).rows) ok(r.a.filter(v => v !== 0).length >= 5);
  for (const r of planning(2, 8, 3).rows) ok(r.a.filter(v => v !== 0).length <= 4);
});

test('generators: feasible by construction, both cores agree, and the answers are finite', () => {
  const cases = [randomSparse(5, 25, 40, 4), cover(5, 25, 40, 3), transport(5, 4, 6), planning(5, 8, 3), blend(5, 12, 16), degenerate(5, 12, 20)];
  for (const p of cases) {
    const revised = solveLP({ ...p, core: 'revised' });
    const tableau = solveLP(p);
    eq(revised.status, 'optimal');
    eq(tableau.status, 'optimal');
    near(revised.f, tableau.f, 1e-9 * Math.max(1, Math.abs(tableau.f)));
    ok(Number.isFinite(revised.f));
  }
});

test('generators: transport supplies cover the demand and planning capacity covers the stock balance', () => {
  const t = transport(9, 3, 4);
  const supply = t.rows.slice(0, 3).reduce((s, r) => s + r.b, 0);
  const demand = t.rows.slice(3).reduce((s, r) => s + r.b, 0);
  ok(supply >= demand);
  ok(planning(9, 10, 2).rows.every(r => r.b >= 2));
});
