const CLOSE = 1e-6;
const STEPS = 80;
const PROBE = 1e-6;
const FLOOR = 1e-9;

const numbersIn = (node, out) => {
  if (!node || typeof node !== 'object') return out;
  if (node.t === 'num' && node.v !== 0 && Number.isFinite(node.v)) out.push(Math.abs(node.v));
  for (const value of Object.values(node)) if (value && typeof value === 'object') numbersIn(value, out);
  return out;
};

const floorOf = M => {
  const found = M.cons.flatMap(c => numbersIn(c.ra, numbersIn(c.la, [])));
  for (const d of M.defs) numbersIn(d.ast, found);
  return FLOOR * found.reduce((least, v) => Math.min(least, v), 1);
};

function misses(M, x) {
  const E = M.run(x);
  return M.cons.map(c => {
    const d = c.l(E) - c.r(E);
    if (c.op === '=') return d;
    const excess = c.op === '<' ? d * c.s : -d * c.s;
    return excess > 0 ? d : 0;
  });
}

function solveDense(A, b) {
  const n = b.length;
  const rows = A.map((row, i) => [...row, b[i]]);
  const pivots = [];
  for (let col = 0; col < n; col++) {
    const top = pivots.length;
    let at = top;
    for (let i = top + 1; i < n; i++) if (Math.abs(rows[i][col]) > Math.abs(rows[at][col])) at = i;
    if (!(Math.abs(rows[at][col]) > 1e-13)) continue;
    [rows[top], rows[at]] = [rows[at], rows[top]];
    for (let i = 0; i < n; i++) {
      if (i === top) continue;
      const factor = rows[i][col] / rows[top][col];
      for (let j = col; j <= n; j++) rows[i][j] -= factor * rows[top][j];
    }
    pivots.push(col);
  }
  const x = Array(n).fill(0);
  pivots.forEach((col, i) => { x[col] = rows[i][n] / rows[i][col]; });
  return x;
}

const dot = (u, v) => u.reduce((s, a, i) => s + a * v[i], 0);

function step(M, x, free, floor) {
  const size = free.map(j => Math.max(Math.abs(x[j]), floor));
  const at = misses(M, x);
  const columns = free.map((j, k) => {
    const h = PROBE * size[k];
    const up = x.slice(), down = x.slice();
    up[j] += h;
    down[j] -= h;
    const a = misses(M, up), b = misses(M, down);
    return at.map((v, i) => (v === 0 && M.cons[i].op !== '=' ? 0 : ((a[i] - b[i]) / (2 * h)) * size[k]));
  });
  const A = [], b = [];
  for (let i = 0; i < at.length; i++) {
    const row = columns.map(c => c[i]);
    const big = row.reduce((s, v) => Math.max(s, Math.abs(v)), 0);
    if (!Number.isFinite(big) || !Number.isFinite(at[i])) return null;
    if (big === 0) {
      if (at[i] !== 0) return null;
      continue;
    }
    A.push(row.map(v => v / big));
    b.push(at[i] / big);
  }
  let z;
  if (A.length <= free.length) {
    const y = solveDense(A.map(u => A.map(v => dot(u, v))), b);
    z = free.map((_, k) => A.reduce((s, row, i) => s + row[k] * y[i], 0));
  } else {
    const column = k => A.map(row => row[k]);
    z = solveDense(free.map((_, k) => free.map((__, m) => dot(column(k), column(m)))), free.map((_, k) => dot(column(k), b)));
  }
  const solved = A.every((row, i) => Math.abs(dot(row, z) - b[i]) <= CLOSE);
  return { z, size, solved, far: z.reduce((s, v) => Math.max(s, Math.abs(v)), 0) };
}

const STARTS = 40;
const NUDGES = [0.05, 0.005, 0.0005];
const GAIN = 1e-9;

export function betterNearby(M, x) {
  if (M.cons.some(c => c.op === '=')) return false;
  const floor = numbersIn(M.obj.ast, [floorOf(M) / FLOOR]).reduce((least, v) => Math.min(least, v));
  const value = p => {
    const E = M.run(p);
    const inside = M.cons.every(c => (c.op === '<') === (c.s > 0) ? c.l(E) <= c.r(E) : c.l(E) >= c.r(E));
    return inside ? M.obj.sign * M.obj.f(E) : NaN;
  };
  const here = value(x);
  if (!Number.isFinite(here)) return false;
  const least = here - GAIN * Math.abs(here);
  return M.unk.some((slot, j) => !M.ints.includes(slot) && NUDGES.some(share => [-1, 1].some(side => {
    const p = Array.from(x);
    p[j] += side * share * Math.max(Math.abs(p[j]), floor);
    return value(p) < least;
  })));
}

export function searchBox(M, lo, hi) {
  if (!M.unk.length || !lo.every((v, j) => Number.isFinite(v) && Number.isFinite(hi[j]) && hi[j] >= v)) return null;
  for (let k = 1; k <= STARTS; k++) {
    const start = lo.map((v, j) => v + (hi[j] - v) * ((k * Math.sqrt(2 * j + 3)) % 1));
    const got = settleRoots(M, start);
    if (got.settled && got.x.every((v, j) => v >= lo[j] && v <= hi[j]) && M.cons.every(c => M.holds(c, M.run(got.x)))) return Array.from(got.x);
  }
  return null;
}

export function settleRoots(M, start) {
  const free = M.unk.map((_, j) => j).filter(j => !M.ints.includes(M.unk[j]));
  const floor = floorOf(M);
  const close = s => s !== null && s.solved && s.far <= CLOSE;
  let s = step(M, start, free, floor);
  if (close(s)) return { x: start, settled: true };
  const x = Array.from(start);
  for (let i = 0; i < STEPS && s !== null && free.length; i++) {
    const damp = Math.min(1, 1 / Math.max(s.far, 1e-300));
    free.forEach((j, k) => { x[j] -= (s.far > 10 ? damp * 10 : 1) * s.z[k] * s.size[k]; });
    s = step(M, x, free, floor);
    if (close(s)) return { x, settled: true };
  }
  return { x: start, settled: false };
}
