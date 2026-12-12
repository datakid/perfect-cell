import { test, eq, ok, throws } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { Q } from '../../src/engine/num/rational.js';

const show = f => ({ c0: Q.toString(f.c0), coef: [...f.coef].map(([i, v]) => [i, Q.toString(v)]).sort((a, b) => a[0] - b[0]) });
const sides = (text, k = 0) => {
  const M = build(text);
  return [show(M.affineExact(M.cons[k].la)), show(M.affineExact(M.cons[k].ra)), M];
};

test('affineExact: whole and decimal coefficients are exact fractions', () => {
  const [l, r] = sides('3x = 1');
  eq(l, { c0: '0', coef: [[0, '3']] });
  eq(r, { c0: '1', coef: [] });
  const [l2, r2] = sides('0.1x + 0.2y <= 0.3');
  eq(l2, { c0: '0', coef: [[0, '1/10'], [1, '1/5']] });
  eq(r2, { c0: '3/10', coef: [] });
  const [l3] = sides('4.50 * x + 1e-3 * y <= 1');
  eq(l3, { c0: '0', coef: [[0, '9/2'], [1, '1/1000']] });
});

test('affineExact: percentages, quotients and negation', () => {
  eq(sides('6.5% * x <= 1')[0], { c0: '0', coef: [[0, '13/200']] });
  eq(sides('x / 3 + y / 6 <= 1')[0], { c0: '0', coef: [[0, '1/3'], [1, '1/6']] });
  eq(sides('(x + 1) / 4 <= 1')[0], { c0: '1/4', coef: [[0, '1/4']] });
  eq(sides('-x - -y <= 1')[0], { c0: '0', coef: [[0, '-1'], [1, '1']] });
  eq(sides('10% * (x - 2) <= 1')[0], { c0: '-1/5', coef: [[0, '1/10']] });
  eq(sides('(x + 3)% <= 1')[0], { c0: '3/100', coef: [[0, '1/100']] });
});

test('affineExact: constant subexpressions are folded exactly, not through doubles', () => {
  eq(sides('(1 / 3) * x <= 1')[0], { c0: '0', coef: [[0, '1/3']] });
  eq(sides('x * (1 / 3 + 1 / 6) <= 1')[0], { c0: '0', coef: [[0, '1/2']] });
  eq(sides('2 * 3 + x <= 1')[0], { c0: '6', coef: [[0, '1']] });
  eq(sides('2 ^ 10 * x <= 1')[0], { c0: '0', coef: [[0, '1024']] });
  eq(sides('2 ^ -2 * x <= 1')[0], { c0: '0', coef: [[0, '1/4']] });
  eq(sides('x * (0.1 + 0.2) <= 1')[0], { c0: '0', coef: [[0, '3/10']] });
  eq(sides('(x + 1) ^ 1 <= 5')[0], { c0: '1', coef: [[0, '1']] });
});

test('affineExact: definitions expand in any order and share their form', () => {
  const [l, r] = sides('a = 4\nb = a * 2\nb + x <= 9');
  eq(l, { c0: '8', coef: [[0, '1']] });
  eq(r, { c0: '9', coef: [] });
  const [l2] = sides('c = 0.1 * d\nd = 3\nc * x + 2 <= 9');
  eq(l2, { c0: '2', coef: [[0, '3/10']] });
  const [l3] = sides('p = x + 2y\nq = p / 2\nq + p <= 12');
  eq(l3, { c0: '0', coef: [[0, '3/2'], [1, '3']] });
});

test('affineExact: like terms combine and cancel exactly', () => {
  eq(sides('0.1x + 0.2x - 0.3x <= 1')[0], { c0: '0', coef: [[0, '0']] });
  eq(sides('x + y + x <= 1')[0], { c0: '0', coef: [[0, '2'], [1, '1']] });
  eq(sides('x - x + 3 <= 1')[0], { c0: '3', coef: [[0, '0']] });
});

test('affineExact: literals past double precision keep every digit when the parser carries the text', () => {
  const [l] = sides('0.1234567890123456789 * x <= 1');
  eq(l.coef[0][1], '1234567890123456789/10000000000000000000');
});

test('affineExact: named constants, functions and fractional powers go through doubles and are flagged', () => {
  const clean = build('0.1 * x + y / 3 <= 1');
  clean.affineExact(clean.cons[0].la);
  eq(clean.inexactInput(), false);
  for (const text of ['pi * x <= 1', 'sqrt(2) * x <= 1', '2 ^ 0.5 * x <= 1', 'x * exp(1) <= 1', 'e * x <= 1']) {
    const M = build(text);
    const f = M.affineExact(M.cons[0].la);
    eq(M.inexactInput(), true, text);
    const float = M.affine(M.cons[0].la).coef.get(0);
    eq(Q.toNumber(f.coef.get(0)), float, text);
  }
});

test('affineExact: powers up to 512 in either direction are exact, beyond that they are flagged rather than expanded', () => {
  const M = build('2 ^ 100 * x <= 1');
  eq(Q.toString(M.affineExact(M.cons[0].la).coef.get(0)), '1267650600228229401496703205376');
  eq(M.inexactInput(), false);
  const over = build('2 ^ 513 * x <= 1');
  eq(Q.toNumber(over.affineExact(over.cons[0].la).coef.get(0)), 2 ** 513);
  eq(over.inexactInput(), true);
  const negative = build('2 ^ -513 * x <= 1');
  negative.affineExact(negative.cons[0].la);
  eq(negative.inexactInput(), true);
  const N = build('2 ^ 512 * x <= 1');
  eq(Q.toString(N.affineExact(N.cons[0].la).coef.get(0)), (2n ** 512n).toString());
  eq(N.inexactInput(), false);
  const D = build('2 ^ -512 * x <= 1');
  eq(Q.toString(D.affineExact(D.cons[0].la).coef.get(0)), '1/' + (2n ** 512n).toString());
  eq(D.inexactInput(), false);
});

test('affineExact: non-affine expressions are refused the same way as the float form', () => {
  const M = build('x * y <= 1');
  throws(() => M.affineExact(M.cons[0].la), /non-affine/);
  const N = build('x / y <= 1');
  throws(() => N.affineExact(N.cons[0].la), /non-affine/);
});

test('affineExact: a constant quotient by zero is a failure of the exact path, not a silent number', () => {
  const M = build('x + 1 / 0 <= 1');
  throws(() => M.affineExact(M.cons[0].la), /division by zero/);
});

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function expression(r, depth) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const decimal = () => (r() < 0.5 ? String(int(0, 20)) : (int(0, 99) / 10).toFixed(1));
  const names = ['x', 'y', 'z'];
  if (depth === 0) return r() < 0.5 ? names[int(0, 2)] : decimal();
  const a = expression(r, depth - 1);
  const b = expression(r, depth - 1);
  const kind = int(0, 5);
  if (kind === 0) return '(' + a + ' + ' + b + ')';
  if (kind === 1) return '(' + a + ' - ' + b + ')';
  if (kind === 2) return decimal() + ' * (' + a + ')';
  if (kind === 3) return '(' + a + ') / ' + int(2, 9);
  if (kind === 4) return int(1, 50) + '% * (' + a + ')';
  return '(' + a + ') * ' + decimal();
}

test('affineExact: 300 random affine expressions equal the float form to rounding error and are never flagged', () => {
  const r = rng(515);
  let compared = 0;
  for (let i = 0; i < 300; i++) {
    const text = expression(r, 3) + ' + x + y + z <= ' + expression(r, 1);
    const M = build(text);
    const [c] = M.cons;
    if (!c || M.classes.cons[0] !== 'affine') continue;
    const e = M.affineExact(c.la);
    const f = M.affine(c.la);
    eq(M.inexactInput(), false, text);
    const close = (q, v) => Math.abs(Q.toNumber(q) - v) <= 1e-12 * (1 + Math.abs(v));
    ok(close(e.c0, f.c0), text + ' constant');
    for (const [k, v] of f.coef) ok(close(e.coef.get(k), v), text + ' coefficient ' + k);
    compared++;
  }
  ok(compared > 150, 'compared ' + compared);
});
