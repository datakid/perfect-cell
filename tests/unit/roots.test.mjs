import { test, eq, ok, throws } from '../lib/t.mjs';
import { iv } from '../../src/engine/num/interval.js';
import { compileIntervalSystem } from '../../src/engine/eval/interval.js';
import { isolateRoots } from '../../src/engine/solvers/krawczyk.js';

const at = { s: [0, 0], line: 0 };
const num = v => ({ t: 'num', v, ...at });
const v = slot => ({ t: 'var', slot, ...at });
const un = (t, a) => ({ t, a, ...at });
const bin = (t, a, b) => ({ t, a, b, ...at });
const call = (fn, ...args) => ({ t: 'call', fn, args, ...at });
const model = (n = 1) => ({ unk: Array.from({ length: n }, (_, i) => i), defs: new Map() });
const sq = a => bin('pow', a, num(2));
const always = () => true;

const buf = new DataView(new ArrayBuffer(8));
function ratOf(x) {
  buf.setFloat64(0, x);
  const hi = buf.getUint32(0), lo = buf.getUint32(4);
  const sign = hi >>> 31 ? -1n : 1n, e = (hi >>> 20) & 0x7ff;
  let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let ex;
  if (e === 0) ex = -1074; else { m |= 1n << 52n; ex = e - 1075; }
  return ex >= 0 ? [sign * m * (1n << BigInt(ex)), 1n] : [sign * m, 1n << BigInt(-ex)];
}
function ratOfDecimal(s) {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  const frac = m[3] || '';
  return [BigInt(m[2] + frac) * (m[1] ? -1n : 1n), 10n ** BigInt(frac.length)];
}
const cmp = (a, b) => {
  const l = a[0] * b[1], r = b[0] * a[1];
  return l < r ? -1 : l > r ? 1 : 0;
};
const holds = (box, truth) => box.every((b, i) => cmp(ratOf(b.lo), ratOfDecimal(truth[i])) <= 0 && cmp(ratOfDecimal(truth[i]), ratOf(b.hi)) <= 0);

const SQRT2 = '1.41421356237309504880168872420969807856967187537694';
const PI = '3.14159265358979323846264338327950288419716939937510';

const solve = (nodes, n, box, options = { spend: always }) => isolateRoots(compileIntervalSystem(nodes, model(n)), box, options);
const sorted = list => list.slice().sort((a, b) => a[0].lo - b[0].lo);

test('x squared minus two has two proven roots and nothing else', () => {
  const r = solve([bin('sub', sq(v(0)), num(2))], 1, [iv(-3, 3)]);
  eq([r.coverage, r.unresolved.length, r.limit], ['complete', 0, false]);
  const list = sorted(r.list);
  eq(list.length, 2);
  ok(holds(list[0], ['-' + SQRT2]) && holds(list[1], [SQRT2]));
  ok(list[0][0].hi - list[0][0].lo < 1e-9 && list[1][0].hi - list[1][0].lo < 1e-9);
});

test('a system with no root is excluded completely', () => {
  const r = solve([bin('add', sq(v(0)), num(1))], 1, [iv(-5, 5)]);
  eq([r.list.length, r.coverage, r.unresolved.length], [0, 'complete', 0]);
});

test('a double root cannot be proven unique and is reported as unresolved', () => {
  const r = solve([sq(v(0))], 1, [iv(-1.5, 1)], { spend: always, maxDepth: 30 });
  eq(r.list.length, 0);
  eq(r.coverage, 'incomplete');
  ok(r.unresolved.length >= 1);
  ok(r.unresolved.some(b => b[0].lo <= 0 && 0 <= b[0].hi));
  ok(r.unresolved.some(b => b[0].hi - b[0].lo < 1e-8));
});

test('a root on a split boundary is reported as unresolved, never lost', () => {
  const r = solve([v(0)], 1, [iv(-1, 1)], { spend: always, maxDepth: 12 });
  ok(r.coverage === 'complete' ? r.list.some(b => b[0].lo <= 0 && 0 <= b[0].hi) : r.unresolved.some(b => b[0].lo <= 0 && 0 <= b[0].hi));
});

test('sine has seven roots on an asymmetric interval', () => {
  const r = solve([call('sin', v(0))], 1, [iv(-10.3, 9.7)]);
  eq([r.coverage, r.list.length], ['complete', 7]);
  const list = sorted(r.list);
  const roots = [['-' + PI.replace('3.14159265358979323846264338327950288419716939937510', '9.42477796076937971538793014983850865259150819812531')], ['-6.28318530717958647692528676655900576839433879875021'], ['-' + PI], ['0.0'], [PI], ['6.28318530717958647692528676655900576839433879875021'], ['9.42477796076937971538793014983850865259150819812531']];
  list.forEach((b, i) => ok(holds(b, roots[i]), 'root ' + i));
});

test('a circle and a line meet in two proven points', () => {
  const f1 = bin('sub', bin('add', sq(v(0)), sq(v(1))), num(4));
  const f2 = bin('sub', v(0), v(1));
  const r = solve([f1, f2], 2, [iv(-3.3, 3.1), iv(-3.2, 3.4)]);
  eq([r.coverage, r.list.length], ['complete', 2]);
  const list = sorted(r.list);
  ok(holds(list[0], ['-' + SQRT2, '-' + SQRT2]) && holds(list[1], [SQRT2, SQRT2]));
});

test('a nonlinear system with exponentials and several roots', () => {
  const f1 = bin('sub', call('exp', v(0)), v(1));
  const f2 = bin('sub', bin('add', sq(v(0)), sq(v(1))), num(4));
  const r = solve([f1, f2], 2, [iv(-3.3, 3.1), iv(-0.3, 8.4)]);
  eq([r.coverage, r.list.length], ['complete', 2]);
  for (const b of r.list) {
    const x = (b[0].lo + b[0].hi) / 2, y = (b[1].lo + b[1].hi) / 2;
    ok(Math.abs(Math.exp(x) - y) < 1e-3 && Math.abs(x * x + y * y - 4) < 1e-2);
  }
});

test('the work budget stops the search honestly', () => {
  let left = 40;
  const system = compileIntervalSystem([call('sin', v(0))], model(1));
  const r = isolateRoots(system, [iv(-10.3, 9.7)], { spend: n => (left -= n) >= 0 });
  eq([r.limit, r.coverage], [true, 'incomplete']);
  ok(r.unresolved.length > 0);
  const full = isolateRoots(system, [iv(-10.3, 9.7)], { spend: always });
  ok(r.list.length < full.list.length);
  const some = r.list.length ? r.list : [];
  for (const b of some) ok(full.list.some(f => f[0].lo <= b[0].lo && b[0].hi <= f[0].hi || b[0].lo <= f[0].lo && f[0].hi <= b[0].hi));
});

test('the box count limit applies too', () => {
  const r = solve([call('sin', v(0))], 1, [iv(-10.3, 9.7)], { spend: always, maxBoxes: 10 });
  eq([r.limit, r.coverage, r.boxes], [true, 'incomplete', 10]);
});

test('a root is still found when part of the box is outside the domain, and that part stays unresolved', () => {
  const r = solve([bin('sub', call('sqrt', v(0)), num(1))], 1, [iv(-2, 5)], { spend: always });
  ok(r.list.some(b => holds(b, ['1.0'])));
  eq(r.list.length, 1);
  eq(r.coverage, 'incomplete');
  eq(r.limit, false);
  ok(r.boxes < 5000);
  ok(r.unresolved.length > 0 && r.unresolved.length <= 32);
  ok(r.unresolved.some(b => b[0].lo <= -1.9) && r.unresolved.some(b => b[0].hi >= -1e-3 && b[0].lo < 0));
  ok(r.unresolved.every(b => b[0].lo < 0 || (b[0].lo === 0)));
});

test('a box inside the domain is complete', () => {
  const r = solve([bin('sub', call('sqrt', v(0)), num(1))], 1, [iv(0, 5)], { spend: always });
  eq([r.coverage, r.list.length], ['complete', 1]);
  ok(holds(r.list[0], ['1.0']));
});

test('many unresolved boxes are reported as a few hulls that still cover them', () => {
  const r = solve([sq(v(0))], 1, [iv(-1.5, 1)], { spend: always, maxDepth: 20, maxBoxes: 20000, report: 4 });
  ok(r.unresolved.length <= 4 && r.unresolved.length >= 1);
  ok(r.unresolved.some(b => b[0].lo <= 0 && 0 <= b[0].hi));
  const wide = solve([sq(v(0))], 1, [iv(-1.5, 1)], { spend: always, maxDepth: 20, report: 1000 });
  ok(wide.unresolved.length >= r.unresolved.length);
});

test('every proven box holds exactly one root and none are lost, for random polynomials', () => {
  let s = 31;
  const rand = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let trial = 0; trial < 60; trial++) {
    const count = 1 + Math.floor(rand() * 4);
    const roots = [];
    while (roots.length < count) {
      const r = Math.round((rand() * 8 - 4) * 20 + 0.37) / 20;
      if (roots.every(q => Math.abs(q - r) > 0.3)) roots.push(r);
    }
    let node = bin('sub', v(0), num(roots[0]));
    for (const r of roots.slice(1)) node = bin('mul', node, bin('sub', v(0), num(r)));
    const out = solve([node], 1, [iv(-4.71, 4.93)], { spend: always, maxDepth: 70 });
    eq(out.coverage, 'complete', 'trial ' + trial);
    eq(out.list.length, count, 'trial ' + trial);
    for (const r of roots) eq(out.list.filter(b => b[0].lo <= r && r <= b[0].hi).length, 1, 'root ' + r);
    for (const b of out.list) eq(roots.filter(r => b[0].lo <= r && r <= b[0].hi).length, 1, 'box ' + b[0].lo);
  }
});

test('invalid requests are refused', () => {
  const system = compileIntervalSystem([v(0)], model(1));
  throws(() => isolateRoots(system, [], { spend: always }), /bounded box/);
  throws(() => isolateRoots(system, [iv(0, Infinity)], { spend: always }), /bounded box/);
  throws(() => isolateRoots(system, [iv(0, 1)], {}), /bounded box/);
  throws(() => isolateRoots(system, [{ lo: 0, hi: 1, d: true }], { spend: always }), /bounded box/);
});

test('unneeded work is not spent on boxes that are excluded at once', () => {
  let spent = 0;
  const system = compileIntervalSystem([bin('add', sq(v(0)), num(1))], model(1));
  const r = isolateRoots(system, [iv(-5, 5)], { spend: n => { spent += n; return true; } });
  eq(r.boxes, 1);
  eq(spent, 2 * system.cost);
});

test('a permutation Jacobian is inverted with pivoting', () => {
  const r = solve([bin('sub', v(1), num(1)), bin('sub', v(0), num(2))], 2, [iv(0.5, 4.3), iv(0.2, 3.1)]);
  eq([r.coverage, r.list.length], ['complete', 1]);
  ok(holds(r.list[0], ['2.0', '1.0']));
});

test('values that touch zero are never excluded', () => {
  const r = solve([un('neg', call('abs', v(0)))], 1, [iv(0, 1)], { spend: always, maxDepth: 20 });
  eq(r.coverage, 'incomplete');
  ok(r.unresolved.some(b => b[0].lo === 0 && b[0].hi < 1e-5));
  const s = solve([sq(v(0))], 1, [iv(0, 1)], { spend: always, maxDepth: 20 });
  eq(s.coverage, 'incomplete');
});

test('a point evaluation that fails leaves the box unresolved instead of failing', () => {
  const stub = {
    cost: 1,
    values: () => [iv(-1, 1)],
    evaluate: box => (box.every(b => b.lo === b.hi) ? null : { values: [iv(-1, 1)], jacobian: [[iv(1, 2)]] })
  };
  const r = isolateRoots(stub, [iv(0, 8)], { spend: always, maxDepth: 3 });
  eq([r.coverage, r.list.length, r.unresolved.length], ['incomplete', 0, 8]);
});

test('a proven box is tightened with budget, and stops when it cannot shrink further', () => {
  const system = compileIntervalSystem([bin('sub', v(0), num(1))], model(1));
  const args = [];
  const r = isolateRoots(system, [iv(0.3, 2.3)], { spend: n => { args.push(n); return true; } });
  eq(r.list.length, 1);
  ok(r.list[0][0].hi - r.list[0][0].lo < 1e-12);
  ok(args.length < 15, 'spent ' + args.length + ' times');
  ok(args.every(n => n === 2 * system.cost));
  let calls = 0;
  const starved = isolateRoots(system, [iv(0.3, 2.3)], { spend: () => calls++ === 0 });
  eq(starved.list.length, 1);
  ok(starved.list[0][0].hi - starved.list[0][0].lo > 1.9);
  eq([starved.coverage, starved.limit], ['complete', false]);
});

test('without any budget the whole box is reported unresolved', () => {
  const system = compileIntervalSystem([call('sin', v(0))], model(1));
  const r = isolateRoots(system, [iv(-1, 2)], { spend: () => false });
  eq([r.list, r.coverage, r.limit, r.boxes], [[], 'incomplete', true, 0]);
  eq(r.unresolved.length, 1);
  eq([r.unresolved[0][0].lo, r.unresolved[0][0].hi], [-1, 2]);
});

test('stopping on the box limit keeps deferred and waiting boxes in the report', () => {
  const r = solve([bin('sub', call('sqrt', v(0)), num(1))], 1, [iv(-2, 5)], { spend: always, maxBoxes: 2 });
  eq([r.limit, r.coverage], [true, 'incomplete']);
  const covered = x => r.unresolved.some(b => b[0].lo <= x && x <= b[0].hi);
  ok(covered(-1) && covered(3));
});

test('compressed unresolved hulls cover every unresolved box in two dimensions', () => {
  const circle = bin('sub', bin('add', sq(v(0)), sq(v(1))), num(1));
  const wide = solve([circle, circle], 2, [iv(-2.1, 2.2), iv(-2.3, 2.05)], { spend: always, maxDepth: 7, report: 100000 });
  const few = solve([circle, circle], 2, [iv(-2.1, 2.2), iv(-2.3, 2.05)], { spend: always, maxDepth: 7, report: 5 });
  ok(wide.unresolved.length > 20 && few.unresolved.length <= 5);
  for (const b of wide.unresolved) ok(few.unresolved.some(h => h.every((hi, k) => hi.lo <= b[k].lo && b[k].hi <= hi.hi)), 'box not covered');
  ok(few.unresolved.every(h => h.every(x => x.lo <= x.hi)));
});
