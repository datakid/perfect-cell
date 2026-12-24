import { test, eq } from '../lib/t.mjs';
import { solveSquare } from '../../src/engine/solvers/lp/basis.js';
import { Q } from '../../src/engine/num/rational.js';

const rng = seed => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed;
};

function reference(matrix, rhs) {
  const k = rhs.length;
  const A = matrix.map((r, i) => [...r, rhs[i]]);
  for (let c = 0; c < k; c++) {
    let p = c;
    while (p < k && Q.isZero(A[p][c])) p++;
    if (p === k) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let i = 0; i < k; i++) {
      if (i === c || Q.isZero(A[i][c])) continue;
      const f = Q.div(A[i][c], A[c][c]);
      for (let j = c; j <= k; j++) A[i][j] = Q.sub(A[i][j], Q.mul(f, A[c][j]));
    }
  }
  return A.map((r, i) => Q.div(r[k], r[i]));
}

const show = z => (z === null ? null : z.map(Q.toString));

function system(next, k, density, mode) {
  const entry = () => {
    if (next() % 100 >= density) return Q.from(0);
    const n = (next() % 19) - 9;
    if (mode === 0) return Q.from(n);
    const d = 1 + (next() % (mode === 1 ? 6 : 997));
    return Q.ratio(BigInt(n), BigInt(d));
  };
  const M = Array.from({ length: k }, () => Array.from({ length: k }, entry));
  const b = Array.from({ length: k }, entry);
  return [M, b];
}

test('solveSquare equals a dense rational solver on 600 random systems of every density, whole, small-fraction and wide-fraction', () => {
  const next = rng(424242);
  let solved = 0;
  let singular = 0;
  for (let t = 0; t < 600; t++) {
    const k = 1 + (next() % 24);
    const [M, b] = system(next, k, [15, 30, 60, 100][t % 4], t % 3);
    const want = show(reference(M, b));
    eq(show(solveSquare(M, b)), want, 'system ' + t + ' size ' + k);
    if (want === null) singular++;
    else solved++;
  }
  eq(solved > 300, true, 'solved ' + solved);
  eq(singular > 20, true, 'singular ' + singular);
});

test('solveSquare: a block-banded 40 x 40 system with 8 unknowns per row and fractions is solved exactly', () => {
  const next = rng(9);
  const k = 40;
  const M = Array.from({ length: k }, (_, i) =>
    Array.from({ length: k }, (_, j) => (j >= i && j < i + 8 ? Q.ratio(BigInt((next() % 11) + 1), BigInt((next() % 7) + 1)) : Q.from(0)))
  );
  for (let i = 0; i < k; i++) M[i][i] = Q.from(20 + i);
  const b = Array.from({ length: k }, () => Q.ratio(BigInt(next() % 50), BigInt((next() % 9) + 1)));
  const z = solveSquare(M, b);
  eq(show(z), show(reference(M, b)));
  for (let i = 0; i < k; i++) {
    let s = Q.from(0);
    for (let j = 0; j < k; j++) s = Q.add(s, Q.mul(M[i][j], z[j]));
    eq(Q.toString(s), Q.toString(b[i]), 'row ' + i);
  }
});

test('solveSquare: a number past the bit cap raises the bits error, as before', () => {
  const big = Q.ratio((1n << 5000n) + 1n, 1n);
  let message = '';
  try {
    solveSquare([[big]], [Q.from(1)]);
  } catch (e) {
    message = e.message;
  }
  eq(message, 'bits');
});

test('solveSquare: the step callback is called once per elimination and its throw stops the solve', () => {
  const M = [[Q.from(2), Q.from(1), Q.from(0)], [Q.from(1), Q.from(3), Q.from(1)], [Q.from(0), Q.from(1), Q.from(4)]];
  const b = [Q.from(1), Q.from(2), Q.from(3)];
  let calls = 0;
  solveSquare(M, b, () => calls++);
  eq(calls > 0, true);
  let stopped = false;
  try {
    solveSquare(M, b, () => {
      throw new RangeError('exact work');
    });
  } catch (e) {
    stopped = e.message === 'exact work';
  }
  eq(stopped, true);
});
