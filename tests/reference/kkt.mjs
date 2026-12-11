const gcd = (a, b) => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};
const norm = (n, d) => {
  if (d < 0n) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1n;
  return [n / g, d / g];
};
const add = (a, b) => norm(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const sub = (a, b) => norm(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const mul = (a, b) => norm(a[0] * b[0], a[1] * b[1]);
const div = (a, b) => {
  if (b[0] === 0n) throw new RangeError('division by zero');
  return norm(a[0] * b[1], a[1] * b[0]);
};
const sign = a => (a[0] < 0n ? -1 : a[0] > 0n ? 1 : 0);
const ZERO = [0n, 1n];
const ONE = [1n, 1n];
const dot = (u, v) => u.reduce((s, x, i) => add(s, mul(x, v[i])), ZERO);

function parseDecimal(s) {
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s.trim());
  if (!m || !(m[2] || m[3])) throw new TypeError('not a number: ' + s);
  const frac = m[3] || '', e = Number(m[4] || 0) - frac.length;
  const n = BigInt((m[2] || '0') + frac) * (m[1] === '-' ? -1n : 1n);
  return e >= 0 ? norm(n * 10n ** BigInt(e), 1n) : norm(n, 10n ** BigInt(-e));
}

export function parseQ(v) {
  if (typeof v === 'bigint') return [v, 1n];
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new TypeError('not finite');
    return parseDecimal(String(v));
  }
  const s = String(v);
  const slash = s.indexOf('/');
  return slash < 0 ? parseDecimal(s) : div(parseDecimal(s.slice(0, slash)), parseDecimal(s.slice(slash + 1)));
}

export function showQ(q) {
  return q[1] === 1n ? String(q[0]) : q[0] + '/' + q[1];
}

function psdQ(matrix) {
  const A = matrix.map(row => row.slice());
  const k = A.length;
  for (let i = 0; i < k; i++) {
    if (A[i].length !== k) throw new RangeError('matrix is not square');
    for (let j = 0; j < i; j++) if (sign(sub(A[i][j], A[j][i])) !== 0) throw new RangeError('matrix is not symmetric');
  }
  for (let i = 0; i < k; i++) {
    const p = A[i][i];
    if (sign(p) < 0) return false;
    if (sign(p) === 0) {
      if (A[i].some((v, j) => j > i && sign(v) !== 0)) return false;
      continue;
    }
    for (let j = i + 1; j < k; j++) {
      const f = div(A[j][i], p);
      if (sign(f) === 0) continue;
      for (let c = i; c < k; c++) A[j][c] = sub(A[j][c], mul(f, A[i][c]));
    }
  }
  return true;
}

export function isPSD(matrix) {
  return psdQ(matrix.map(row => row.map(v => parseQ(v))));
}

function nullSpace(rows, n) {
  const R = rows.map(r => r.slice());
  const pivots = [];
  let r = 0;
  for (let c = 0; c < n && r < R.length; c++) {
    let p = r;
    while (p < R.length && sign(R[p][c]) === 0) p++;
    if (p === R.length) continue;
    [R[r], R[p]] = [R[p], R[r]];
    const lead = R[r][c];
    R[r] = R[r].map(v => div(v, lead));
    for (let i = 0; i < R.length; i++) {
      if (i === r || sign(R[i][c]) === 0) continue;
      const f = R[i][c];
      R[i] = R[i].map((v, k) => sub(v, mul(f, R[r][k])));
    }
    pivots.push(c);
    r++;
  }
  const free = Array.from({ length: n }, (_, c) => c).filter(c => !pivots.includes(c));
  return free.map(f => {
    const z = Array(n).fill(ZERO);
    z[f] = ONE;
    pivots.forEach((c, i) => { z[c] = sub(ZERO, R[i][f]); });
    return z;
  });
}

function solveConsistent(columns, target, n) {
  const k = columns.length;
  const A = Array.from({ length: n }, (_, i) => [...columns.map(col => col[i]), target[i]]);
  let r = 0;
  const lead = [];
  for (let c = 0; c < k; c++) {
    let p = r;
    while (p < n && sign(A[p][c]) === 0) p++;
    if (p === n) return null;
    [A[r], A[p]] = [A[p], A[r]];
    const d = A[r][c];
    A[r] = A[r].map(v => div(v, d));
    for (let i = 0; i < n; i++) {
      if (i === r || sign(A[i][c]) === 0) continue;
      const f = A[i][c];
      A[i] = A[i].map((v, j) => sub(v, mul(f, A[r][j])));
    }
    lead.push(c);
    r++;
  }
  for (let i = r; i < n; i++) if (sign(A[i][k]) !== 0) return null;
  return A.slice(0, k).map(row => row[k]);
}

function subsets(items, limit, visit) {
  const pick = [];
  let found = null;
  const go = start => {
    if (found) return;
    const r = visit(pick);
    if (r) {
      found = r;
      return;
    }
    if (pick.length === limit) return;
    for (let i = start; i < items.length; i++) {
      pick.push(items[i]);
      go(i + 1);
      pick.pop();
    }
  };
  go(0);
  return found;
}

export function checkKKT(problem, point) {
  const n = problem.n;
  const H = problem.H.map(row => row.map(v => parseQ(v))), g = problem.g.map(v => parseQ(v)), x = point.map(v => parseQ(v));
  if (H.length !== n || H.some(r => r.length !== n) || g.length !== n || x.length !== n) throw new RangeError('dimension mismatch');
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (sign(sub(H[i][j], H[j][i])) !== 0) throw new RangeError('H is not symmetric');
  const unit = (j, s) => Array.from({ length: n }, (_, i) => (i === j ? (s > 0 ? ONE : sub(ZERO, ONE)) : ZERO));
  const cons = [];
  for (const r of problem.rows) {
    const a = r.a.map(v => parseQ(v)), b = parseQ(r.b), s = sub(dot(a, x), b);
    if (r.op === '=') cons.push({ grad: a, slack: s, eq: true });
    else if (r.op === '<=') cons.push({ grad: a, slack: s, eq: false });
    else cons.push({ grad: a.map(v => sub(ZERO, v)), slack: sub(ZERO, s), eq: false });
  }
  for (let j = 0; j < n; j++) {
    const lo = problem.lo ? problem.lo[j] : -Infinity, hi = problem.hi ? problem.hi[j] : Infinity;
    if (lo > -Infinity && hi === lo) cons.push({ grad: unit(j, 1), slack: sub(x[j], parseQ(lo)), eq: true });
    else {
      if (lo > -Infinity) cons.push({ grad: unit(j, -1), slack: sub(parseQ(lo), x[j]), eq: false });
      if (hi < Infinity) cons.push({ grad: unit(j, 1), slack: sub(x[j], parseQ(hi)), eq: false });
    }
  }
  const feasible = cons.every(c => (c.eq ? sign(c.slack) === 0 : sign(c.slack) <= 0));
  const Hx = H.map(row => dot(row, x));
  const value = add(mul([1n, 2n], dot(x, Hx)), dot(g, x));
  const none = { feasible, kkt: false, psd: psdQ(H), psdReduced: false, optimal: false, multipliers: null, value: showQ(value) };
  const eqRows = cons.filter(c => c.eq).map(c => c.grad);
  const Z = nullSpace(eqRows, n);
  const reduced = Z.map(zi => Z.map(zj => dot(zi, H.map(row => dot(row, zj)))));
  const psdReduced = Z.length === 0 ? true : psdQ(reduced);
  if (!feasible) return { ...none, psdReduced };
  const active = cons.map((c, i) => i).filter(i => sign(cons[i].slack) === 0);
  const target = Hx.map((v, i) => sub(ZERO, add(v, g[i])));
  const found = subsets(active, n, chosen => {
    const lam = solveConsistent(chosen.map(i => cons[i].grad), target, n);
    if (!lam) return null;
    return chosen.every((i, k) => cons[i].eq || sign(lam[k]) >= 0) ? { chosen: chosen.slice(), lam } : null;
  });
  const multipliers = found ? cons.map((c, i) => (found.chosen.includes(i) ? showQ(found.lam[found.chosen.indexOf(i)]) : '0')) : null;
  return { feasible, kkt: Boolean(found), psd: none.psd, psdReduced, optimal: Boolean(found) && psdReduced, multipliers, value: showQ(value) };
}
