import { test, eq, ok, throws } from '../lib/t.mjs';
import { iv, point } from '../../src/engine/num/interval.js';
import { compileIntervalSystem } from '../../src/engine/eval/interval.js';

const at = { s: [0, 0], line: 0 };
const num = v => ({ t: 'num', v, ...at });
const konst = key => ({ t: 'konst', key, ...at });
const v = slot => ({ t: 'var', slot, ...at });
const ref = slot => ({ t: 'ref', slot, ...at });
const un = (t, a) => ({ t, a, ...at });
const bin = (t, a, b) => ({ t, a, b, ...at });
const call = (fn, ...args) => ({ t: 'call', fn, args, ...at });
const model = (unk = [0, 1], defs = []) => ({ unk, defs: new Map(defs.map(d => [d.slot, d])) });

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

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
const encloses = (r, q) => cmp(ratOf(r.lo), q) <= 0 && cmp(q, ratOf(r.hi)) <= 0;

const within = (r, y, tol = 1e-9) => r.lo - tol * (1 + Math.abs(y)) <= y && y <= r.hi + tol * (1 + Math.abs(y));

function run(node, m, box) {
  const out = compileIntervalSystem([node], m).evaluate(box);
  return out && { v: out.values[0], g: out.jacobian[0] };
}

test('derivatives of simple expressions enclose the exact derivative', () => {
  const m = model();
  const box = [iv(1, 2), iv(2, 3)];
  const sq = run(bin('pow', v(0), num(2)), m, box);
  ok(sq.g[0].lo <= 2 && sq.g[0].hi >= 4 && sq.g[0].hi - sq.g[0].lo < 2.001);
  eq(sq.g[1], point(0));
  const prod = run(bin('mul', v(0), v(1)), m, box);
  ok(within(prod.g[0], 2.5) && prod.g[0].lo <= 2 && prod.g[0].hi >= 3);
  ok(prod.g[1].lo <= 1 && prod.g[1].hi >= 2);
  const quo = run(bin('div', v(0), v(1)), m, box);
  ok(quo.g[0].lo <= 1 / 3 && quo.g[0].hi >= 0.5);
  ok(quo.g[1].lo <= -2 / 4 && quo.g[1].hi >= -1 / 9);
  const chain = run(call('sin', bin('pow', v(0), num(2))), m, box);
  const xs = [1, 1.5, 2];
  for (const x of xs) ok(within(chain.g[0], 2 * x * Math.cos(x * x)));
  const pw = run(bin('pow', v(0), v(1)), m, box);
  for (const [x, y] of [[1, 2], [2, 3], [1.5, 2.5]]) {
    ok(within(pw.g[0], y * Math.pow(x, y - 1)));
    ok(within(pw.g[1], Math.pow(x, y) * Math.log(x)));
  }
});

test('constants have exactly zero gradient and sums keep unit slopes exact', () => {
  const m = model();
  const box = [iv(1, 2), iv(2, 3)];
  const c = run(bin('add', num(3), konst('pi')), m, box);
  eq(c.g, [point(0), point(0)]);
  const s = run(bin('add', v(0), num(5)), m, box);
  eq(s.g, [point(1), point(0)]);
  const d = run(bin('sub', num(5), v(1)), m, box);
  eq(d.g, [point(0), point(-1)]);
  const n = run(un('neg', v(0)), m, box);
  eq(n.g, [point(-1), point(0)]);
  const z = run(bin('pow', v(0), num(0)), m, box);
  eq([z.v, z.g], [point(1), [point(0), point(0)]]);
});

test('negative, fractional and variable exponents differentiate correctly', () => {
  const m = model();
  const box = [iv(1, 2), iv(1, 2)];
  const inv = run(bin('pow', v(0), un('neg', num(2))), m, box);
  for (const x of [1, 1.5, 2]) ok(within(inv.g[0], -2 * Math.pow(x, -3)));
  const root = run(bin('pow', v(0), num(0.5)), m, box);
  for (const x of [1, 1.5, 2]) ok(within(root.g[0], 0.5 * Math.pow(x, -0.5)));
  const expo = run(bin('pow', num(2), v(0)), m, box);
  for (const x of [1, 1.5, 2]) ok(within(expo.g[0], Math.pow(2, x) * Math.LN2));
  const both = run(bin('pow', v(0), bin('add', v(0), v(1))), m, box);
  for (const [x, y] of [[1, 1], [2, 2], [1.5, 1.2]]) {
    ok(within(both.g[0], Math.pow(x, x + y) * (Math.log(x) + (x + y) / x)));
    ok(within(both.g[1], Math.pow(x, x + y) * Math.log(x)));
  }
});

test('definitions are shared and differentiated through refs', () => {
  const m = model([0], [{ slot: 4, node: bin('pow', v(0), num(2)), line: 0 }]);
  const r = run(bin('add', ref(4), ref(4)), m, [iv(1, 2)]);
  for (const x of [1, 1.5, 2]) ok(within(r.g[0], 4 * x));
  const sys = compileIntervalSystem([bin('add', v(0), num(1))], m);
  eq(sys.cost, 3);
  eq(compileIntervalSystem([ref(4), ref(4)], m).cost, 5);
});

test('every smooth function has its derivative enclosed', () => {
  const m = model([0]);
  const cases = [['sqrt', 1, 4, x => 0.5 / Math.sqrt(x)], ['sin', 0, 3, Math.cos], ['cos', 0, 3, x => -Math.sin(x)], ['tan', 0, 1, x => 1 / Math.cos(x) ** 2], ['asin', -0.5, 0.5, x => 1 / Math.sqrt(1 - x * x)], ['acos', -0.5, 0.5, x => -1 / Math.sqrt(1 - x * x)], ['atan', -2, 2, x => 1 / (1 + x * x)], ['ln', 1, 5, x => 1 / x], ['log', 1, 5, x => 1 / (x * Math.LN10)], ['exp', -1, 2, Math.exp]];
  for (const [fn, lo, hi, d] of cases) {
    const r = run(call(fn, v(0)), m, [iv(lo, hi)]);
    for (let k = 0; k <= 10; k++) {
      const x = lo + (hi - lo) * k / 10;
      ok(within(r.g[0], d(x)), fn + "'(" + x + ') = ' + d(x) + ' outside [' + r.g[0].lo + ', ' + r.g[0].hi + ']');
    }
  }
});

test('non smooth functions give no usable derivative unless their argument is constant', () => {
  const m = model([0]);
  for (const fn of ['abs', 'round', 'floor', 'ceil', 'sign']) {
    eq(run(call(fn, v(0)), m, [iv(1, 2)]), null, fn);
    const c = run(call(fn, num(-2.5)), m, [iv(1, 2)]);
    eq(c.g, [point(0)], fn + ' of a constant');
  }
  eq(run(call('min', v(0), num(1)), m, [iv(1, 2)]), null);
  eq(run(call('max', v(0), num(1)), m, [iv(1, 2)]), null);
  eq(run(call('max', num(1), num(2)), m, [iv(1, 2)]).v, point(2));
});

test('boxes that cannot be evaluated safely give no enclosure', () => {
  const m = model([0]);
  const sys = compileIntervalSystem([call('sqrt', v(0))], m);
  ok(sys.evaluate([iv(1, 4)]));
  eq(sys.evaluate([iv(-1, 4)]), null);
  eq(sys.evaluate([iv(0, 4)]), null);
  eq(sys.evaluate([iv(1, Infinity)]), null);
  eq(sys.evaluate([iv(1, 2), iv(1, 2)]), null);
  eq(sys.evaluate([]), null);
  eq(sys.evaluate([{ lo: 1, hi: 2, d: true }]), null);
  eq(run(bin('div', num(1), v(0)), m, [iv(-1, 1)]), null);
  ok(run(bin('div', num(1), v(0)), m, [iv(1, 2)]));
  eq(run(call('ln', v(0)), m, [iv(0, 1)]), null);
});

test('build errors match the value evaluator', () => {
  const m = model([0]);
  throws(() => compileIntervalSystem([{ t: 'name', key: 'q', raw: 'q', ...at }], m), /Unresolved name q/);
  throws(() => compileIntervalSystem([{ t: 'list', ...at }], m), /Unsupported node list/);
  throws(() => compileIntervalSystem([call('nope', v(0))], m), /Unknown function nope/);
  throws(() => compileIntervalSystem([call('sin')], m), /needs an argument/);
  throws(() => compileIntervalSystem([v(5)], m), /not an unknown/);
  throws(() => compileIntervalSystem([ref(5)], m), /Unknown definition slot 5/);
  throws(() => compileIntervalSystem([konst('tau')], m), /Unknown constant/);
  throws(() => compileIntervalSystem([ref(1)], model([0], [{ slot: 1, node: ref(1), line: 0 }])), /Cyclic definition/);
});

function refDual(n, x, defs) {
  const k = x.length;
  const cst = value => ({ v: value, g: Array(k).fill(0) });
  switch (n.t) {
    case 'num': return cst(n.v);
    case 'konst': return cst(n.key === 'pi' ? Math.PI : Math.E);
    case 'var': return { v: x[n.slot], g: x.map((_, j) => (j === n.slot ? 1 : 0)) };
    case 'ref': return refDual(defs.get(n.slot).node, x, defs);
    case 'neg': { const a = refDual(n.a, x, defs); return { v: -a.v, g: a.g.map(g => -g) }; }
    case 'pct': { const a = refDual(n.a, x, defs); return { v: a.v / 100, g: a.g.map(g => g / 100) }; }
    case 'add': { const a = refDual(n.a, x, defs), b = refDual(n.b, x, defs); return { v: a.v + b.v, g: a.g.map((g, j) => g + b.g[j]) }; }
    case 'sub': { const a = refDual(n.a, x, defs), b = refDual(n.b, x, defs); return { v: a.v - b.v, g: a.g.map((g, j) => g - b.g[j]) }; }
    case 'mul': { const a = refDual(n.a, x, defs), b = refDual(n.b, x, defs); return { v: a.v * b.v, g: a.g.map((g, j) => g * b.v + a.v * b.g[j]) }; }
    case 'div': { const a = refDual(n.a, x, defs), b = refDual(n.b, x, defs); return { v: a.v / b.v, g: a.g.map((g, j) => (g * b.v - a.v * b.g[j]) / (b.v * b.v)) }; }
    case 'pow': { const a = refDual(n.a, x, defs), b = refDual(n.b, x, defs); const val = Math.pow(a.v, b.v); return { v: val, g: a.g.map((g, j) => val * (b.g[j] * Math.log(a.v) + b.v * g / a.v)) }; }
    case 'call': {
      const a = refDual(n.args[0], x, defs);
      const d = { sqrt: [Math.sqrt, u => 0.5 / Math.sqrt(u)], sin: [Math.sin, Math.cos], cos: [Math.cos, u => -Math.sin(u)], tan: [Math.tan, u => 1 / Math.cos(u) ** 2], asin: [Math.asin, u => 1 / Math.sqrt(1 - u * u)], acos: [Math.acos, u => -1 / Math.sqrt(1 - u * u)], atan: [Math.atan, u => 1 / (1 + u * u)], ln: [Math.log, u => 1 / u], log: [Math.log10, u => 1 / (u * Math.LN10)], exp: [Math.exp, Math.exp] }[n.fn];
      return { v: d[0](a.v), g: a.g.map(g => d[1](a.v) * g) };
    }
    default: throw new Error('bad');
  }
}

function smoothTree(rand, depth) {
  const r = rand();
  if (depth === 0 || r < 0.2) {
    const k = rand();
    if (k < 0.5) return v(Math.floor(rand() * 2));
    if (k < 0.9) return num(Math.round((rand() * 6 - 3) * 100) / 100);
    return konst(rand() < 0.5 ? 'pi' : 'e');
  }
  if (r < 0.28) return un('neg', smoothTree(rand, depth - 1));
  if (r < 0.31) return un('pct', smoothTree(rand, depth - 1));
  if (r < 0.7) return bin(['add', 'sub', 'mul', 'div'][Math.floor(rand() * 4)], smoothTree(rand, depth - 1), smoothTree(rand, depth - 1));
  if (r < 0.8) return bin('pow', smoothTree(rand, depth - 1), rand() < 0.6 ? num([2, 3, 0.5, -1, 4, 1.5, 0][Math.floor(rand() * 7)]) : smoothTree(rand, depth - 1));
  const fns = ['sqrt', 'sin', 'cos', 'exp', 'ln', 'atan', 'tan', 'asin', 'acos', 'log'];
  return call(fns[Math.floor(rand() * fns.length)], smoothTree(rand, depth - 1));
}

test('P-deriv: the interval gradient encloses the exact gradient at points of the box', () => {
  const rand = rng(777);
  const m = model([0, 1]);
  let checked = 0, usable = 0;
  for (let t = 0; t < 500; t++) {
    const tree = smoothTree(rand, 4);
    const lo0 = rand() * 4 - 2, lo1 = rand() * 4 - 2;
    const box = [iv(lo0, lo0 + 0.05 + rand()), iv(lo1, lo1 + 0.05 + rand())];
    const out = compileIntervalSystem([tree], m).evaluate(box);
    if (!out) continue;
    usable++;
    for (let k = 0; k < 20; k++) {
      const x = [box[0].lo + (box[0].hi - box[0].lo) * rand(), box[1].lo + (box[1].hi - box[1].lo) * rand()];
      const d = refDual(tree, x, new Map());
      if (!Number.isFinite(d.v) || !d.g.every(Number.isFinite)) continue;
      ok(within(out.values[0], d.v), 'value of tree ' + t);
      d.g.forEach((g, j) => ok(within(out.jacobian[0][j], g), 'gradient ' + j + ' of tree ' + t + ' at ' + x + ': ' + g + ' outside [' + out.jacobian[0][j].lo + ', ' + out.jacobian[0][j].hi + ']'));
      checked++;
    }
  }
  ok(usable > 100 && checked > 2000, usable + ' usable trees, ' + checked + ' points');
});

test('the decimal logarithm derivative encloses its true value at a point', () => {
  const r = run(call('log', v(0)), model([0]), [point(2)]);
  ok(encloses(r.g[0], ratOfDecimal('0.217147240951625913825564459458302541147198503')));
});

test('constant subexpressions stay constant when they feed an exponent', () => {
  const m = model([0]);
  const box = [iv(1, 2)];
  for (const exponent of [bin('mul', num(2), num(1)), bin('add', num(1), num(1)), bin('div', num(4), num(2)), bin('sub', num(3), num(1)), un('neg', un('neg', num(2))), un('pct', num(200)), call('max', num(1), num(2))]) {
    const r = run(bin('pow', v(0), exponent), m, box);
    ok(r.g[0].lo >= 1.99 && r.g[0].hi <= 4.01, 'gradient [' + r.g[0].lo + ', ' + r.g[0].hi + ']');
  }
});

test('a shared definition is differentiated once per call', () => {
  const chain = depth => {
    const defs = [{ slot: 100, node: v(0), line: 0 }];
    for (let k = 1; k <= depth; k++) defs.push({ slot: 100 + k, node: bin('add', ref(99 + k), ref(99 + k)), line: k });
    return model([0], defs);
  };
  const count = depth => {
    let reads = 0;
    const box = new Proxy([iv(1, 2)], { get: (target, key) => { if (key === '0') reads++; return target[key]; } });
    const sys = compileIntervalSystem([ref(100 + depth)], chain(depth));
    reads = 0;
    sys.evaluate(box);
    return reads;
  };
  eq(count(12), count(1));
});

test('value only evaluation refuses unsafe boxes and unsafe values', () => {
  const sys = compileIntervalSystem([call('sqrt', v(0))], model([0]));
  ok(sys.values([iv(1, 4)]));
  eq(sys.values([iv(1, Infinity)]), null);
  eq(sys.values([]), null);
  eq(sys.values([iv(1, 2), iv(1, 2)]), null);
  eq(sys.values([{ lo: 1, hi: 2, d: true }]), null);
  eq(sys.values([iv(-3, -1)]), null);
  eq(sys.values([iv(-1, 4)]), null);
  eq(compileIntervalSystem([bin('div', num(1), v(0))], model([0])).values([iv(-1, 1)]), null);
  const jac = compileIntervalSystem([call('abs', v(0))], model([0]));
  eq(jac.evaluate([iv(1, 2)]), null);
  ok(jac.values([iv(1, 2)]));
});

test('constant systems still need a finite, doubt free box', () => {
  const sys = compileIntervalSystem([num(5)], model([0]));
  ok(sys.evaluate([iv(0, 1)]));
  eq(sys.evaluate([iv(0, Infinity)]), null);
  eq(sys.evaluate([{ lo: 1, hi: 2, d: true }]), null);
  eq(sys.evaluate([]), null);
  eq(sys.evaluate([iv(0, 1), iv(0, 1)]), null);
});
