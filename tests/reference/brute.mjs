export function bruteForce({ lo, hi, objective, feasible, sense, eps = 1e-9, limit = 1e6 }) {
  const n = lo.length;
  let points = 1;
  for (let i = 0; i < n; i++) {
    if (!Number.isInteger(lo[i]) || !Number.isInteger(hi[i]) || hi[i] < lo[i]) throw new Error('bad bounds at ' + i);
    points *= hi[i] - lo[i] + 1;
    if (points > limit) throw new Error('more than ' + limit + ' points');
  }
  const sign = sense === 'min' ? 1 : sense === 'max' ? -1 : 0;
  const x = lo.slice();
  let best = null, count = 0, feasibleCount = 0;
  let winners = [];
  for (let k = 0; k < points; k++) {
    count++;
    if (!feasible || feasible(x)) {
      feasibleCount++;
      if (sign === 0) {
        winners = [x.slice()];
        best = 0;
      } else {
        const f = sign * objective(x);
        if (best === null || f < best - eps) {
          best = f;
          winners = [x.slice()];
        } else if (Math.abs(f - best) <= eps) {
          winners.push(x.slice());
        }
      }
    }
    let i = n - 1;
    while (i >= 0 && x[i] === hi[i]) {
      x[i] = lo[i];
      i--;
    }
    if (i >= 0) x[i]++;
  }
  return {
    feasible: feasibleCount > 0,
    count,
    feasibleCount,
    value: best === null || sign === 0 ? null : sign * best,
    points: winners
  };
}

export function linearRows(rows, eps = 1e-9) {
  return x => rows.every(r => {
    let s = 0;
    for (let i = 0; i < r.a.length; i++) s += r.a[i] * x[i];
    if (r.op === '<=') return s <= r.b + eps;
    if (r.op === '>=') return s >= r.b - eps;
    return Math.abs(s - r.b) <= eps;
  });
}

export function dot(c, x) {
  let s = 0;
  for (let i = 0; i < c.length; i++) s += c[i] * x[i];
  return s;
}
