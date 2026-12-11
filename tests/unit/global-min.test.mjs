import { test, eq, ok, throws } from '../lib/t.mjs';
import { iv } from '../../src/engine/num/interval.js';
import { minimizeGlobal } from '../../src/engine/solvers/ibb.js';

const at = { s: [0, 0], line: 0 };
const num = v => ({ t: 'num', v, ...at });
const v = slot => ({ t: 'var', slot, ...at });
const un = (t, a) => ({ t, a, ...at });
const bin = (t, a, b) => ({ t, a, b, ...at });
const call = (fn, ...args) => ({ t: 'call', fn, args, ...at });
const sq = a => bin('pow', a, num(2));
const model = (n, obj, cons = []) => ({ unk: Array.from({ length: n }, (_, i) => i), defs: new Map(), obj, cons, ints: [] });
const goal = (node, sign = 1) => ({ sign, node, line: 1, label: 'goal' });
const con = (op, l, r) => ({ op, l, r, line: 2, ...at });
const budget = n => {
  let left = n;
  return () => left-- > 0;
};

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('a double well has the same minimum at both roots, found with a tiny gap', () => {
  const m = model(1, goal(sq(bin('sub', sq(v(0)), num(2)))));
  const r = minimizeGlobal(m, [iv(-3, 3)], { spend: budget(200000), tolerance: 1e-9 });
  ok(r.bound <= 0 && r.best.upper >= 0 && r.best.upper < 1e-8);
  ok(r.gap <= 1e-8);
  ok(Math.abs(Math.abs(r.best.x[0]) - Math.SQRT2) < 1e-3);
  eq(r.unresolved, []);
  eq(r.certificate.box, { lo: [-3], hi: [3] });
  eq([r.certificate.lower, r.certificate.upper], [r.bound, r.best.upper]);
});

test('a constraint moves the minimum', () => {
  const m = model(1, goal(sq(v(0))), [con('>', v(0), num(1))]);
  const r = minimizeGlobal(m, [iv(-3, 3)], { spend: budget(200000), tolerance: 1e-9 });
  ok(r.bound <= 1 && r.best.upper >= 1 && r.best.upper < 1 + 1e-6);
  ok(r.best.x[0] >= 1);
  ok(r.gap <= 1e-6);
});

test('maximising flips the direction', () => {
  const m = model(1, goal(bin('sub', num(4), sq(v(0))), -1));
  const r = minimizeGlobal(m, [iv(-3, 3)], { spend: budget(200000), tolerance: 1e-9 });
  ok(r.best.upper <= -4 + 1e-6 && r.bound <= -4 + 1e-9 && r.bound >= -4 - 1e-6);
  ok(Math.abs(r.best.x[0]) < 1e-3);
});

test('Himmelblau has four global minima with value zero', () => {
  const f = bin('add', sq(bin('sub', bin('add', sq(v(0)), v(1)), num(11))), sq(bin('sub', bin('add', v(0), sq(v(1))), num(7))));
  const r = minimizeGlobal(model(2, goal(f)), [iv(-5, 5), iv(-5, 5)], { spend: budget(2000000), tolerance: 1e-4 });
  ok(r.bound <= 0 && r.best.upper >= 0);
  ok(r.gap <= 1e-3, 'gap ' + r.gap);
  const x = r.best.x;
  const near = [[3, 2], [-2.805118, 3.131312], [-3.779310, -3.283186], [3.584428, -1.848126]].some(([a, b]) => Math.abs(x[0] - a) < 0.05 && Math.abs(x[1] - b) < 0.05);
  ok(near, 'incumbent at ' + x);
});

test('a constrained two dimensional problem', () => {
  const f = bin('add', sq(bin('sub', v(0), num(3))), sq(bin('sub', v(1), num(3))));
  const m = model(2, goal(f), [con('<', bin('add', v(0), v(1)), num(4))]);
  const r = minimizeGlobal(m, [iv(-5, 5), iv(-5, 5)], { spend: budget(2000000), tolerance: 1e-6 });
  ok(r.bound <= 2 + 1e-9 && r.best.upper >= 2 - 1e-9 && r.best.upper < 2 + 1e-4);
  ok(Math.abs(r.best.x[0] - 2) < 0.05 && Math.abs(r.best.x[1] - 2) < 0.05);
  ok(r.best.x[0] + r.best.x[1] <= 4);
});

test('an empty feasible set has no minimum and no bound', () => {
  const m = model(1, goal(v(0)), [con('<', v(0), num(0)), con('>', v(0), num(1))]);
  const r = minimizeGlobal(m, [iv(-3, 3)], { spend: budget(100000), tolerance: 1e-6 });
  eq([r.best, r.bound, r.gap, r.unresolved, r.certificate], [null, Infinity, Infinity, [], null]);
});

test('running out of budget keeps a valid bound and reports what is left', () => {
  const f = sq(bin('sub', sq(v(0)), num(2)));
  const r = minimizeGlobal(model(1, goal(f)), [iv(-3, 3)], { spend: budget(15), tolerance: 1e-12 });
  ok(r.unresolved.length > 0 && r.bound <= 0 && r.gap > 1e-12);
});

test('equations are not handled here', () => {
  throws(() => minimizeGlobal(model(1, goal(v(0)), [con('=', v(0), num(1))]), [iv(0, 2)], { spend: budget(10) }), /does not take equations/);
  throws(() => minimizeGlobal({ ...model(1, null), obj: null }, [iv(0, 2)], { spend: budget(10) }), /needs a goal/);
});

test('a function with a partly undefined domain never gets a false bound', () => {
  const m = model(1, goal(bin('sub', call('sqrt', v(0)), v(0))));
  const r = minimizeGlobal(m, [iv(-1, 4)], { spend: budget(300000), tolerance: 1e-6 });
  ok(r.bound === -Infinity || r.bound <= -2 + 1e-9);
  ok(r.unresolved.length > 0 || r.best);
});

test('the lower bound never exceeds the true minimum of random polynomials, with and without a rule', () => {
  const rand = rng(31);
  for (let t = 0; t < 25; t++) {
    const c = [0, 1, 2, 3, 4].map(() => Math.round((rand() * 6 - 3) * 10) / 10);
    const poly = x => c[0] + x * (c[1] + x * (c[2] + x * (c[3] + x * c[4])));
    let node = num(c[4]);
    for (const k of [c[3], c[2], c[1], c[0]]) node = bin('add', bin('mul', node, v(0)), num(k));
    const lo = -1 - rand() * 2, hi = 1 + rand() * 2, cut = rand() * 2 - 1;
    const withRule = t % 2 === 1;
    const from = withRule ? Math.max(lo, cut) : lo;
    let truth = Infinity, at = from;
    for (let i = 0; i <= 40000; i++) {
      const x = from + (hi - from) * i / 40000;
      if (poly(x) < truth) {
        truth = poly(x);
        at = x;
      }
    }
    let a = Math.max(from, at - (hi - from) / 40000), b = Math.min(hi, at + (hi - from) / 40000);
    const phi = (Math.sqrt(5) - 1) / 2;
    for (let i = 0; i < 80; i++) {
      const c1 = b - phi * (b - a), c2 = a + phi * (b - a);
      if (poly(c1) < poly(c2)) b = c2; else a = c1;
    }
    truth = Math.min(truth, poly((a + b) / 2));
    const m = model(1, goal(node), withRule ? [con('>', v(0), num(cut))] : []);
    const r = minimizeGlobal(m, [iv(lo, hi)], { spend: budget(300000), tolerance: 1e-6 });
    ok(r.bound <= truth + 1e-9, 'trial ' + t + ' bound ' + r.bound + ' above ' + truth);
    ok(r.best.upper >= truth - 1e-12, 'trial ' + t + ' incumbent ' + r.best.upper + ' below ' + truth);
    if (withRule) ok(r.best.x[0] >= cut, 'incumbent violates the rule');
  }
});

test('a rule that is only barely met is not certified at the boundary point', () => {
  const m = model(1, goal(sq(v(0))), [con('>', v(0), num(1))]);
  const r = minimizeGlobal(m, [iv(0, 2)], { spend: budget(200000), tolerance: 1e-9 });
  ok(r.best.x[0] > 1, 'incumbent at ' + r.best.x[0]);
  ok(r.gap <= 1e-8);
});

test('the first incumbent is taken at the middle of the box', () => {
  const m = model(1, goal(sq(v(0))));
  const r = minimizeGlobal(m, [iv(-3, 5)], { spend: budget(1000), tolerance: 100 });
  eq(r.best.x, [1]);
  ok(r.bound <= 0 && r.gap <= 100);
});

test('boxes that are partly outside a function domain are never excluded, even when the defined part breaks a rule', () => {
  const m = model(1, goal(v(0)), [con('<', call('sqrt', v(0)), num(-1))]);
  const r = minimizeGlobal(m, [iv(-1, 4)], { spend: budget(100000), tolerance: 1e-6 });
  eq(r.best, null);
  ok(r.unresolved.length > 0);
  ok(r.unresolved.some(u => u.box[0].lo < 0 && u.box[0].hi > -1e-3));
});

test('a goal that is partly undefined keeps its bound open', () => {
  const m = model(1, goal(call('sqrt', v(0))));
  const r = minimizeGlobal(m, [iv(-1, 4)], { spend: budget(100000), tolerance: 1e-6 });
  eq(r.bound, -Infinity);
  ok(r.best.upper < 0.01 && r.best.upper >= 0);
  ok(r.unresolved.length > 0);
});

test('the depth limit for undefined regions is passed through to the search', () => {
  const m = model(1, goal(call('sqrt', v(0))));
  let shallow = 0, normal = 0;
  minimizeGlobal(m, [iv(-1, 4)], { spend: () => { shallow++; return true; }, tolerance: 1e-6, maxDoubtDepth: 2 });
  minimizeGlobal(m, [iv(-1, 4)], { spend: () => { normal++; return true; }, tolerance: 1e-6 });
  ok(shallow < 100, 'shallow ' + shallow);
  ok(normal > 1000, 'normal ' + normal);
});
