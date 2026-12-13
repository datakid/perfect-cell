import { q, add, sub, mul, div, neg, cmp, checkStandardLP } from './exact.mjs';

const zero = q(0n), one = q(1n), minusOne = q(-1n);
const get = (row, j) => row.get(j) ?? zero;
const exhausted = Symbol('limit');

export function solveStandard(A, b, c, { workLimit = 1_000_000, maxBits = 2048, sensitivity = false } = {}) {
  const m = b.length, n = c.length;
  if (A.length !== m || A.some(row => row.length !== n) || !Number.isSafeInteger(workLimit) || workLimit < 0 || !Number.isSafeInteger(maxBits) || maxBits < 1) throw new RangeError('Invalid standard LP');
  let work = 0, pivots = 0;
  function spend(k) {
    if (workLimit - work < k) { work = workLimit; throw exhausted; }
    work += k;
  }
  function checked(v) {
    if (typeof v?.n !== 'bigint' || typeof v.d !== 'bigint' || v.d <= 0n) throw new TypeError('Expected rational');
    if ((v.n < 0n ? -v.n : v.n).toString(2).length > maxBits || v.d.toString(2).length > maxBits) throw exhausted;
    return v;
  }
  function eliminate(row, pivot, factor) {
    if (!factor.n) return;
    spend(pivot.size);
    for (const [j,v] of pivot) {
      const next = checked(sub(get(row,j),mul(factor,v)));
      if (next.n) row.set(j,next);
      else row.delete(j);
    }
  }
  const basis = [], rhs = [], rows = [], phase = new Map(), goal = new Map();
  const expand = values => {
    const x = Array(n).fill(zero);
    basis.forEach((j,i) => { if (j < n) x[j] = values[i]; });
    return x;
  };
  const dual = (cost, artificial) => b.map((v,i) => {
    const y = checked(sub(artificial,get(cost,n+i)));
    return v.n < 0n ? neg(y) : y;
  });
  function finish(cert) {
    spend(1 + m*n*2 + m + n);
    if (!checkStandardLP(A,b,c,cert)) throw exhausted;
    const result = { ...cert, basis, work, pivots };
    if (sensitivity && cert.kind === 'optimal' && basis.every(j => j < n) && rhs.every(v => v.n > 0n) && m*m <= workLimit-work) {
      spend(m*m);
      result.ranges = b.map((v,j) => {
        let lower = null, upper = null;
        for (let i = 0; i < m; i++) {
          const column = get(rows[i],n+j);
          if (!column.n) continue;
          const d = v.n < 0n ? neg(column) : column;
          const limit = div(neg(rhs[i]),d);
          if (d.n > 0n && (!lower || cmp(limit,lower) > 0)) lower = limit;
          if (d.n < 0n && (!upper || cmp(limit,upper) < 0)) upper = limit;
        }
        return {lower,upper};
      });
      result.work = work;
    }
    return result;
  }
  try {
    spend(1 + m*n + m + n);
    for (let j = 0; j < n; j++) if (checked(c[j]).n) goal.set(j,c[j]);
    for (let i = 0; i < m; i++) {
      const flip = checked(b[i]).n < 0n;
      rhs.push(flip ? neg(b[i]) : b[i]);
      const row = new Map();
      for (let j = 0; j < n; j++) {
        const a = checked(A[i][j]);
        if (a.n) row.set(j,flip ? neg(a) : a);
      }
      eliminate(phase,row,minusOne);
      row.set(n+i,one);
      rows.push(row);
      basis.push(n+i);
    }
    for (;;) {
      spend(1 + m + phase.size + goal.size);
      const feasible = basis.every((j,i) => j < n || !rhs[i].n);
      let enter = Infinity;
      for (const [j,v] of phase) if (v.n > 0n && j < enter) enter = j;
      if (feasible) for (const [j,v] of goal) if (j < enter && v.n > 0n && !phase.has(j)) enter = j;
      if (enter === Infinity) {
        const y1 = dual(phase,minusOne);
        if (!feasible) return finish({kind:'infeasible', y:y1});
        let weight = zero;
        for (const [j,v] of goal) if (j < n && v.n > 0n) {
          const ratio = checked(div(v,neg(get(phase,j))));
          if (cmp(ratio,weight) > 0) weight = ratio;
        }
        const y = dual(goal,zero).map((v,i) => checked(add(v,mul(weight,y1[i]))));
        return finish({kind:'optimal', x:expand(rhs), y});
      }
      let leave = -1, best;
      for (let i = 0; i < m; i++) {
        const d = get(rows[i],enter);
        if (d.n <= 0n) continue;
        const ratio = checked(div(rhs[i],d));
        const order = leave < 0 ? -1 : cmp(ratio,best);
        if (order < 0 || (!order && basis[i] < basis[leave])) { leave = i; best = ratio; }
      }
      if (leave < 0) {
        if (!feasible || enter >= n) throw exhausted;
        const ray = expand(rows.map(row => neg(get(row,enter))));
        ray[enter] = one;
        return finish({kind:'unbounded', x:expand(rhs), ray});
      }
      const pivot = rows[leave], scale = pivot.get(enter);
      spend(pivot.size + m);
      for (const [j,v] of pivot) pivot.set(j,checked(div(v,scale)));
      basis[leave] = enter;
      rhs[leave] = best;
      for (let i = 0; i < m; i++) if (i !== leave && rows[i].has(enter)) {
        const factor = rows[i].get(enter);
        rhs[i] = checked(sub(rhs[i],mul(factor,best)));
        eliminate(rows[i],pivot,factor);
      }
      eliminate(phase,pivot,get(phase,enter));
      eliminate(goal,pivot,get(goal,enter));
      pivots++;
    }
  } catch (error) {
    if (error !== exhausted) throw error;
    return { kind:'inconclusive', work, pivots };
  }
}
