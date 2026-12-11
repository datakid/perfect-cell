import { test, eq, ok, throws } from '../lib/t.mjs';
import { iv, point, entire } from '../../src/engine/num/interval.js';
import { compileInterval, assumedFunctions, literal } from '../../src/engine/eval/interval.js';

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

test('integer literals are exact points and decimals are widened to hold the written value', () => {
  eq(literal(3), point(3));
  eq(literal(-7), point(-7));
  const tenth = literal(0.1);
  ok(tenth.lo < 0.1 && 0.1 < tenth.hi);
  ok(encloses(tenth, ratOfDecimal('0.1')));
  ok(encloses(literal(0.7), ratOfDecimal('0.7')));
  ok(encloses(literal(123456.789), ratOfDecimal('123456.789')));
  eq(literal(Infinity), entire(true));
  eq(literal(NaN), entire(true));
  ok(literal(2 ** 60).lo < 2 ** 60);
});

test('constants pi and e are enclosed', () => {
  const run = n => compileInterval(n, model())([]);
  ok(encloses(run(konst('pi')), ratOfDecimal('3.14159265358979323846264338327950288419716939937510')));
  ok(encloses(run(konst('e')), ratOfDecimal('2.71828182845904523536028747135266249775724709369995')));
  throws(() => compileInterval(konst('tau'), model()), /Unknown constant/);
});

test('arithmetic nodes evaluate over a box', () => {
  const m = model();
  const box = [iv(1, 2), iv(3, 4)];
  const run = n => compileInterval(n, m)(box);
  const s = run(bin('add', v(0), v(1)));
  ok(s.lo <= 4 && s.hi >= 6 && s.hi - s.lo < 2.001);
  const d = run(bin('sub', v(1), v(0)));
  ok(d.lo <= 1 && d.hi >= 3);
  const p = run(bin('mul', v(0), v(1)));
  ok(p.lo <= 3 && p.hi >= 8);
  const q = run(bin('div', v(1), v(0)));
  ok(q.lo <= 1.5 && q.hi >= 4);
  const n = run(un('neg', v(0)));
  eq([n.lo, n.hi], [-2, -1]);
  const pc = run(un('pct', num(50)));
  ok(pc.lo < 0.5 && pc.hi > 0.5 && pc.hi - pc.lo < 1e-15);
  eq(run(bin('div', v(0), num(0))), entire(false));
});

test('powers use exact integer forms and the real form otherwise', () => {
  const m = model();
  const sq = compileInterval(bin('pow', v(0), num(2)), m)([iv(-3, 2)]);
  eq(sq.lo, 0);
  ok(sq.hi >= 9);
  const cube = compileInterval(bin('pow', v(0), num(3)), m)([iv(-3, 2)]);
  ok(cube.lo <= -27 && cube.hi >= 8);
  const neg = compileInterval(bin('pow', v(0), un('neg', num(2))), m)([iv(2, 4)]);
  ok(neg.lo <= 1 / 16 && neg.hi >= 0.25);
  const real = compileInterval(bin('pow', v(0), num(0.5)), m)([iv(4, 9)]);
  ok(real.lo <= 2 && real.hi >= 3);
  eq(compileInterval(bin('pow', v(0), num(0.5)), m)([iv(-4, 9)]), entire(true));
});

test('every function is wired to its interval version', () => {
  const m = model([0]);
  const run = (fn, lo, hi) => compileInterval(call(fn, v(0)), m)([iv(lo, hi)]);
  const cases = [['sqrt', 4, 9, 2, 3], ['abs', -3, 2, 0, 3], ['exp', 0, 1, 1, Math.E], ['ln', 1, Math.E, 0, 1], ['log', 1, 100, 0, 2], ['sin', 0, 1, 0, Math.sin(1)], ['cos', 0, 1, Math.cos(1), 1], ['tan', 0, 1, 0, Math.tan(1)], ['asin', 0, 1, 0, Math.PI / 2], ['acos', 0, 1, 0, Math.PI / 2], ['atan', 0, 1, 0, Math.PI / 4], ['round', 0.4, 2.6, 0, 3], ['floor', 0.4, 2.6, 0, 2], ['ceil', 0.4, 2.6, 1, 3], ['sign', -2, 5, -1, 1]];
  for (const [fn, lo, hi, a, b] of cases) {
    const r = run(fn, lo, hi);
    ok(r.lo <= Math.min(a, b) + 1e-12 && r.hi >= Math.max(a, b) - 1e-12 && r.hi - r.lo < Math.abs(b - a) + 1e-9, fn + ' [' + r.lo + ', ' + r.hi + ']');
  }
});

test('min and max fold over all arguments', () => {
  const m = model([0, 1]);
  const box = [iv(1, 5), iv(2, 3)];
  eq(compileInterval(call('min', v(0), v(1), num(4)), m)(box), iv(1, 3));
  eq(compileInterval(call('max', v(0), v(1), num(4)), m)(box), iv(4, 5));
  eq(compileInterval(call('max', v(0)), m)(box), iv(1, 5));
});

test('definitions are shared and evaluated through refs', () => {
  const def = { slot: 5, node: bin('add', v(0), num(1)), line: 0 };
  const m = model([0], [def]);
  const f = compileInterval(bin('mul', ref(5), ref(5)), m);
  const r = f([iv(1, 2)]);
  ok(r.lo <= 4 && r.hi >= 9);
  eq(f([iv(1, 2)]), r);
  const chained = model([0], [def, { slot: 6, node: bin('mul', ref(5), num(2)), line: 1 }]);
  const c = compileInterval(ref(6), chained)([iv(1, 2)]);
  ok(c.lo <= 4 && c.hi >= 6);
});

test('doubt flows from the domain of a function to the result', () => {
  const m = model([0]);
  eq(compileInterval(call('sqrt', v(0)), m)([iv(-1, 1)]).d, true);
  eq(compileInterval(bin('add', call('ln', v(0)), num(1)), m)([iv(0, 1)]).d, true);
  eq(compileInterval(call('sqrt', v(0)), m)([iv(0, 1)]).d, false);
});

test('bad trees are reported, not guessed', () => {
  const m = model([0]);
  throws(() => compileInterval({ t: 'name', key: 'x', raw: 'x', ...at }, m), /Unresolved name x/);
  throws(() => compileInterval({ t: 'list', items: [], ...at }, m), /Unsupported node list/);
  throws(() => compileInterval(call('frob', v(0)), m), /Unknown function frob/);
  throws(() => compileInterval(call('sqrt'), m), /needs an argument/);
  throws(() => compileInterval(v(9), m), /not an unknown/);
  throws(() => compileInterval(ref(9), m), /Unknown definition slot 9/);
  const cyc = model([0], [{ slot: 1, node: ref(2), line: 0 }, { slot: 2, node: ref(1), line: 1 }]);
  throws(() => compileInterval(ref(1), cyc), /Cyclic definition/);
});

function floatEval(n, x, defs) {
  switch (n.t) {
    case 'num': return n.v;
    case 'konst': return n.key === 'pi' ? Math.PI : Math.E;
    case 'var': return x[n.slot];
    case 'ref': return floatEval(defs.get(n.slot).node, x, defs);
    case 'neg': return -floatEval(n.a, x, defs);
    case 'pct': return floatEval(n.a, x, defs) / 100;
    case 'add': return floatEval(n.a, x, defs) + floatEval(n.b, x, defs);
    case 'sub': return floatEval(n.a, x, defs) - floatEval(n.b, x, defs);
    case 'mul': return floatEval(n.a, x, defs) * floatEval(n.b, x, defs);
    case 'div': return floatEval(n.a, x, defs) / floatEval(n.b, x, defs);
    case 'pow': return Math.pow(floatEval(n.a, x, defs), floatEval(n.b, x, defs));
    case 'call': {
      const a = n.args.map(arg => floatEval(arg, x, defs));
      const f = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10, exp: Math.exp, min: Math.min, max: Math.max, round: Math.round, floor: Math.floor, ceil: Math.ceil, sign: Math.sign }[n.fn];
      return f(...a);
    }
    default: throw new Error('bad');
  }
}

function randomTree(rand, depth) {
  const r = rand();
  if (depth === 0 || r < 0.2) {
    const k = rand();
    if (k < 0.45) return v(Math.floor(rand() * 2));
    if (k < 0.9) return num(Math.round((rand() * 8 - 4) * 100) / 100);
    return konst(rand() < 0.5 ? 'pi' : 'e');
  }
  if (r < 0.28) return un('neg', randomTree(rand, depth - 1));
  if (r < 0.32) return un('pct', randomTree(rand, depth - 1));
  if (r < 0.7) return bin(['add', 'sub', 'mul', 'div'][Math.floor(rand() * 4)], randomTree(rand, depth - 1), randomTree(rand, depth - 1));
  if (r < 0.78) return bin('pow', randomTree(rand, depth - 1), num([2, 3, 0.5, -1, 4, 1.5][Math.floor(rand() * 6)]));
  const fns = ['sqrt', 'abs', 'sin', 'cos', 'exp', 'ln', 'atan', 'min', 'max', 'floor', 'ceil', 'round', 'sign', 'tan'];
  const fn = fns[Math.floor(rand() * fns.length)];
  return call(fn, ...(fn === 'min' || fn === 'max' ? [randomTree(rand, depth - 1), randomTree(rand, depth - 1)] : [randomTree(rand, depth - 1)]));
}

test('P-interval: random points inside a box evaluate inside the interval result', () => {
  const rand = rng(1234);
  const m = model([0, 1]);
  let checked = 0;
  for (let t = 0; t < 600; t++) {
    const tree = randomTree(rand, 4);
    const lo0 = rand() * 6 - 3, lo1 = rand() * 6 - 3;
    const box = [iv(lo0, lo0 + rand() * 2), iv(lo1, lo1 + rand() * 2)];
    const r = compileInterval(tree, m)(box);
    for (let k = 0; k < 50; k++) {
      const x = [box[0].lo + (box[0].hi - box[0].lo) * rand(), box[1].lo + (box[1].hi - box[1].lo) * rand()];
      const y = floatEval(tree, x, new Map());
      if (Number.isNaN(y)) continue;
      ok(r.lo <= y && y <= r.hi, 'tree ' + t + ' at ' + x + ' gives ' + y + ' outside [' + r.lo + ', ' + r.hi + ']');
      checked++;
    }
  }
  ok(checked > 12000, 'only ' + checked + ' points checked');
});

test('a pole inside the box never produces a finite claim about the undefined points as roots', () => {
  const m = model([0]);
  const pole = bin('div', num(1), v(0));
  const r = compileInterval(pole, m)([iv(-1, 1)]);
  eq([r.lo, r.hi], [-Infinity, Infinity]);
  const masked = compileInterval(call('cos', pole), m)([iv(-1, 1)]);
  eq([masked.lo, masked.hi], [-1, 1]);
  const shifted = compileInterval(bin('sub', call('cos', pole), num(2)), m)([iv(-1, 1)]);
  ok(shifted.hi < 0);
});

test('functions whose accuracy the proof assumes are listed, exact forms are not', () => {
  const m = model([0], [{ slot: 7, node: call('exp', v(0)), line: 0 }]);
  eq(assumedFunctions(bin('add', v(0), num(1)), m), []);
  eq(assumedFunctions(bin('pow', v(0), num(2)), m), []);
  eq(assumedFunctions(bin('pow', v(0), num(1)), m), []);
  eq(assumedFunctions(bin('pow', v(0), num(0)), m), []);
  eq(assumedFunctions(bin('pow', v(0), un('neg', num(2))), m), []);
  eq(assumedFunctions(bin('pow', v(0), num(3)), m), ['pow']);
  eq(assumedFunctions(bin('pow', v(0), un('neg', num(3))), m), ['pow']);
  eq(assumedFunctions(bin('pow', v(0), num(0.5)), m), ['pow']);
  eq(assumedFunctions(bin('pow', v(0), v(0)), m), ['pow']);
  eq(assumedFunctions(call('sin', call('ln', v(0))), m), ['ln', 'sin']);
  eq(assumedFunctions(bin('mul', ref(7), ref(7)), m), ['exp']);
  eq(assumedFunctions(call('abs', v(0)), m), []);
  eq(assumedFunctions(call('max', call('sqrt', v(0)), call('tan', v(0))), m), ['sqrt', 'tan']);
  eq(assumedFunctions(un('pct', un('neg', call('cos', call('atan', call('asin', call('acos', call('log', v(0)))))))), m), ['acos', 'asin', 'atan', 'cos', 'log']);
  eq(assumedFunctions(ref(99), m), []);
});

test('a shared definition is evaluated once per call, however often it is referenced', () => {
  const defs = [{ slot: 100, node: v(0), line: 0 }];
  for (let k = 1; k <= 12; k++) defs.push({ slot: 100 + k, node: bin('add', ref(99 + k), ref(99 + k)), line: k });
  const m = model([0], defs);
  let reads = 0;
  const box = new Proxy([iv(1, 2)], { get: (target, key) => { if (key === '0') reads++; return target[key]; } });
  const r = compileInterval(ref(112), m)(box);
  eq(reads, 1);
  ok(r.lo <= 4096 && r.hi >= 8192);
  reads = 0;
  compileInterval(ref(112), m)(box);
  eq(reads, 1);
});

test('assumed functions are found on either side of every operator and in exponents', () => {
  const m = model([0]);
  for (const t of ['add', 'sub', 'mul', 'div']) {
    eq(assumedFunctions(bin(t, num(1), call('sin', v(0))), m), ['sin']);
    eq(assumedFunctions(bin(t, call('cos', v(0)), num(1)), m), ['cos']);
  }
  eq(assumedFunctions(bin('pow', v(0), call('exp', v(0))), m), ['exp', 'pow']);
  eq(assumedFunctions(bin('pow', call('ln', v(0)), num(2)), m), ['ln']);
});

test('cyclic definitions do not hang the assumption scan', () => {
  const m = model([0], [{ slot: 1, node: bin('add', ref(2), call('exp', v(0))), line: 0 }, { slot: 2, node: ref(1), line: 1 }]);
  eq(assumedFunctions(ref(1), m), ['exp']);
});
