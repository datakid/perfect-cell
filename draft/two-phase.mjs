import { q, add, sub, mul, div, neg, cmp, qdot, exactSolve, checkStandardLP } from './exact.mjs';

const zero = q(0n), one = q(1n), minusOne = q(-1n);
export function solveStandard(A, b, c, { workLimit = 1_000_000, maxBits = 2048 } = {}) {
  const m = b.length, n = c.length, N = m + n;
  if (A.length !== m || !A.every(row => row.length === n) || !Number.isSafeInteger(workLimit) || workLimit < 0) throw new RangeError('Invalid standard LP');
  let work = 0;
  const spend = k => Number.isSafeInteger(k) && k <= workLimit - work ? (work += k, true) : false;
  const options = { spend, maxBits };
  if (!spend(Math.max(1, m * (m + n)))) return { kind: 'inconclusive', work };
  const rowSign = b.map(v => v.n < 0n ? -1 : 1);
  const rhs = b.map((v, i) => rowSign[i] < 0 ? neg(v) : v);
  const M = A.map((row, i) => [...row.map(v => rowSign[i] < 0 ? neg(v) : v), ...Array.from({ length: m }, (_, j) => i === j ? one : zero)]);
  const cols = Array.from({ length: N }, (_, j) => M.map(r => r[j]));
  const basis = Array.from({ length: m }, (_, i) => n + i);
  const artificialCost = [...c.map(() => zero), ...b.map(() => minusOne)];
  const objectiveCost = [...c, ...b.map(() => zero)];
  const mapDual = y => y.map((v, i) => rowSign[i] < 0 ? neg(v) : v);
  function conclude(cert) {
    if (!spend(Math.max(1, m * n)) || !checkStandardLP(A, b, c, cert)) return { kind: 'inconclusive', work };
    return { ...cert, work, basis: [...basis] };
  }
  while (spend(Math.max(1, m * m + m * N))) {
    const B = M.map(row => basis.map(j => row[j]));
    const Bt = B.map((row, i) => row.map((_, j) => B[j][i]));
    const xB = exactSolve(B, rhs, options);
    const y1 = exactSolve(Bt, basis.map(j => artificialCost[j]), options);
    if (!xB || !y1 || xB.some(v => v.n < 0n)) break;
    const r1 = cols.map((col, j) => sub(artificialCost[j], qdot(col, y1)));
    const feasible = xB.every((v, i) => basis[i] < n || v.n === 0n);
    const y2 = feasible ? exactSolve(Bt, basis.map(j => objectiveCost[j]), options) : null;
    if (feasible && !y2) break;
    const r2 = y2 ? cols.map((col, j) => sub(objectiveCost[j], qdot(col, y2))) : null;
    const basic = new Set(basis);
    const entering = r1.findIndex((v, j) => !basic.has(j) && (v.n > 0n || (v.n === 0n && r2 && r2[j].n > 0n)));
    const expand = values => {
      const x = Array(n).fill(zero);
      basis.forEach((j, i) => { if (j < n) x[j] = values[i]; });
      return x;
    };
    if (entering < 0) {
      if (!feasible) return conclude({ kind: 'infeasible', y: mapDual(y1) });
      let k = zero;
      for (let j = 0; j < n; j++) if (r2[j].n > 0n && r1[j].n < 0n) {
        const needed = div(r2[j], neg(r1[j]));
        if (cmp(needed, k) > 0) k = needed;
      }
      return conclude({ kind: 'optimal', x: expand(xB), y: mapDual(y2.map((v, i) => add(v, mul(k, y1[i])))) });
    }
    const direction = exactSolve(B, cols[entering], options);
    if (!direction) break;
    let leaving = -1, best;
    for (let i = 0; i < m; i++) if (direction[i].n > 0n) {
      const t = div(xB[i], direction[i]), order = leaving < 0 ? -1 : cmp(t, best);
      if (order < 0 || (order === 0 && basis[i] < basis[leaving])) { leaving = i; best = t; }
    }
    if (leaving < 0) {
      if (!feasible || entering >= n) break;
      const ray = expand(direction.map(neg));
      ray[entering] = one;
      return conclude({ kind: 'unbounded', x: expand(xB), ray });
    }
    basis[leaving] = entering;
  }
  return { kind: 'inconclusive', work };
}
