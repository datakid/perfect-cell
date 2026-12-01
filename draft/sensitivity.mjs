import { q, cmp, div, neg, qdot, exactSolve, checkStandardLP } from './exact.mjs';

const zero = q(0n);
export function rhsSensitivity(A, b, c, basis, direction, budget) {
  const m = b.length, n = c.length;
  if (basis.length !== m || new Set(basis).size !== m || basis.some(j => !Number.isInteger(j) || j < 0 || j >= n) || direction.length !== m || A.length !== m || A.some(r => r.length !== n)) return null;
  const B = A.map(row => basis.map(j => row[j]));
  const xB = exactSolve(B, b, budget);
  const dB = exactSolve(B, direction, budget);
  const y = exactSolve(B.map((row, i) => row.map((_, j) => B[j][i])), basis.map(j => c[j]), budget);
  if (!xB || !dB || !y) return null;
  const x = Array(n).fill(zero);
  basis.forEach((j, i) => { x[j] = xB[i]; });
  if (!checkStandardLP(A, b, c, { kind: 'optimal', x, y })) return null;
  let lower = null, upper = null;
  const zeroBasic = [];
  for (let i = 0; i < m; i++) {
    if (xB[i].n === 0n) zeroBasic.push(basis[i]);
    if (dB[i].n === 0n) continue;
    const limit = div(neg(xB[i]), dB[i]);
    if (dB[i].n > 0n) {
      if (lower === null || cmp(limit, lower) > 0) lower = limit;
    } else if (upper === null || cmp(limit, upper) < 0) upper = limit;
  }
  return { slope: qdot(y, direction), lower, upper, zeroBasic, dual: y };
}
