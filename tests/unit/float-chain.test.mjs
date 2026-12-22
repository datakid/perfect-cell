import { test, eq } from '../lib/t.mjs';
import { compileFloat } from '../../src/engine/eval/float.js';

const num = v => ({ t: 'num', v });
const vr = slot => ({ t: 'var', slot });
const rf = slot => ({ t: 'ref', slot });
const bin = (t, a, b) => ({ t, a, b });

const reference = (n, E) => {
  switch (n.t) {
    case 'num': return n.v;
    case 'var': case 'ref': return E[n.slot];
    case 'neg': return -reference(n.a, E);
    case 'add': return reference(n.a, E) + reference(n.b, E);
    case 'sub': return reference(n.a, E) - reference(n.b, E);
    case 'mul': return reference(n.a, E) * reference(n.b, E);
    case 'div': return reference(n.a, E) / reference(n.b, E);
    default: throw new Error(n.t);
  }
};

const rng = seed => () => {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

const SPECIAL = [0, -0, 1, -1, 0.1, 0.3, 1e308, -1e308, 5e-324, Infinity, -Infinity, NaN, 123456789.123456789];

const term = (r, slots) => {
  const k = Math.floor(r() * 7), s = Math.floor(r() * slots), c = SPECIAL[Math.floor(r() * SPECIAL.length)];
  if (k === 0) return bin('mul', num(c), vr(s));
  if (k === 1) return vr(s);
  if (k === 2) return rf(s);
  if (k === 3) return num(c);
  if (k === 4) return { t: 'neg', a: vr(s) };
  if (k === 5) return bin('div', vr(s), num(c || 3));
  return bin('add', vr(s), bin('mul', num(c), rf((s + 1) % slots)));
};

const chain = (r, length, slots) => {
  let node = r() < 0.5 ? term(r, slots) : bin('mul', num(SPECIAL[Math.floor(r() * SPECIAL.length)]), vr(Math.floor(r() * slots)));
  for (let k = 0; k < length; k++) node = bin(r() < 0.5 ? 'add' : 'sub', node, term(r, slots));
  return node;
};

test('a chain of sums and differences evaluates to the same bits as the plain recursion', () => {
  const r = rng(99), slots = 6;
  let bad = 0, total = 0;
  for (let length = 1; length <= 14; length++) for (let rep = 0; rep < 40; rep++) {
    const tree = chain(r, length, slots), f = compileFloat(tree);
    for (let p = 0; p < 6; p++) {
      const E = Float64Array.from({ length: slots }, () => (r() < 0.4 ? SPECIAL[Math.floor(r() * SPECIAL.length)] : r() * 200 - 100));
      total++;
      if (!Object.is(f(E), reference(tree, E))) bad++;
    }
  }
  eq(total, 14 * 40 * 6);
  eq(bad, 0);
});

test('a chain evaluates the left operand first and keeps the order of the additions', () => {
  const tree = bin('add', bin('add', bin('add', num(1e16), num(1)), num(1)), num(-1e16));
  eq(compileFloat(tree)(new Float64Array(0)), 0);
  const sub = bin('sub', bin('sub', bin('add', num(0), vr(0)), vr(1)), vr(2));
  const E = Float64Array.from([0.1, 0.2, 0.3]);
  eq(compileFloat(sub)(E), (0 + 0.1) - 0.2 - 0.3);
});

test('a chain with a negative zero keeps the sign of zero as the plain recursion has it', () => {
  const tree = bin('add', bin('add', bin('mul', num(-1), vr(0)), bin('mul', num(1), vr(1))), bin('mul', num(-0), vr(2)));
  const E = Float64Array.from([0, 0, 5]);
  eq(Object.is(compileFloat(tree)(E), reference(tree, E)), true);
});
