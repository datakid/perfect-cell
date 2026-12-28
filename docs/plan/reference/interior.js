import { createLU } from './lu.js';
import { factorDense, solveDense, reserveDense } from './dense.js';

export const INTERIOR_FROM = 300;
export const INTERIOR_TO = 600;

const PASSES = 30;
const FILL = 2e6;
const GAP = 1e-6;
const SOFT = 1e-9;
const SHRINK = 0.995;
const PUSHES = 40;
const FEAS = 1e-9;

const nothing = iterations => ({ status: 'limit', x: null, f: null, basis: null, iterations });

function gather(form, box) {
  const { n, rows } = form;
  const { wide, lo, hi, loRow, hiRow } = box;
  const m = wide.length;
  let size = 0;
  for (const i of wide) size += rows[i].idx.length;
  let bounds = 0;
  for (let j = 0; j < n; j++) bounds += (lo[j] > -Infinity ? 1 : 0) + (hi[j] < Infinity ? 1 : 0);
  const count = m + bounds;
  const start = new Int32Array(count + 1);
  const index = new Int32Array(size + bounds);
  const value = new Float64Array(size + bounds);
  const rhs = new Float64Array(count);
  const equal = new Uint8Array(count);
  const origin = new Int32Array(count);
  let fill = 0;
  let k = 0;
  for (const i of wide) {
    const r = rows[i];
    const s = r.op === '<' ? -1 : 1;
    for (let t = 0; t < r.idx.length; t++) {
      index[fill] = r.idx[t];
      value[fill++] = s * r.val[t];
    }
    rhs[k] = s * r.b;
    equal[k] = r.op === '=' ? 1 : 0;
    origin[k] = i;
    start[++k] = fill;
  }
  const bound = (j, sign, at, from) => {
    index[fill] = j;
    value[fill++] = sign;
    rhs[k] = sign * at;
    origin[k] = from;
    start[++k] = fill;
  };
  for (let j = 0; j < n; j++) {
    if (lo[j] > -Infinity) bound(j, 1, lo[j], loRow[j]);
    if (hi[j] < Infinity) bound(j, -1, hi[j], hiRow[j]);
  }
  return { n, m, count, start, index, value, rhs, equal, origin };
}

const dot = (G, i, v) => {
  let s = 0;
  for (let t = G.start[i], e = G.start[i + 1]; t < e; t++) s += G.value[t] * v[G.index[t]];
  return s;
};

function centre(G, c, x) {
  const { n, count, start, index, value, rhs, equal } = G;
  const s = new Float64Array(count);
  const z = new Float64Array(count);
  const w = new Float64Array(count);
  const rp = new Float64Array(count);
  const rc = new Float64Array(count);
  const ds = new Float64Array(count);
  const dz = new Float64Array(count);
  const rd = new Float64Array(n);
  const dx = new Float64Array(n);
  let pairs = 0;
  let big = 0;
  for (let i = 0; i < count; i++) {
    big = Math.max(big, Math.abs(rhs[i]));
    if (equal[i]) continue;
    pairs++;
    s[i] = Math.max(1, dot(G, i, x) - rhs[i]);
    z[i] = 1;
  }
  if (!pairs) return null;
  const { cells, stride } = reserveDense(n);
  const step = [1, 1];
  const direction = () => {
    for (let j = 0; j < n; j++) dx[j] = -rd[j];
    for (let i = 0; i < count; i++) {
      const q = equal[i] ? rp[i] / SOFT : rc[i] / s[i] + w[i] * rp[i];
      for (let t = start[i]; t < start[i + 1]; t++) dx[index[t]] += value[t] * q;
    }
    solveDense(n, dx);
    let a = 1;
    let b = 1;
    for (let i = 0; i < count; i++) {
      const q = dot(G, i, dx) - rp[i];
      if (equal[i]) {
        dz[i] = -q / SOFT;
        continue;
      }
      ds[i] = q;
      dz[i] = rc[i] / s[i] - w[i] * q;
      if (ds[i] < 0) a = Math.min(a, -s[i] / ds[i]);
      if (dz[i] < 0) b = Math.min(b, -z[i] / dz[i]);
    }
    step[0] = a;
    step[1] = b;
  };
  for (let pass = 0; pass < PASSES; pass++) {
    rd.set(c);
    let mu = 0;
    let primal = 0;
    let dual = 0;
    let f = 0;
    for (let i = 0; i < count; i++) {
      for (let t = start[i]; t < start[i + 1]; t++) rd[index[t]] -= value[t] * z[i];
      rp[i] = rhs[i] + s[i] - dot(G, i, x);
      primal = Math.max(primal, Math.abs(rp[i]));
      mu += s[i] * z[i];
    }
    for (let j = 0; j < n; j++) {
      dual = Math.max(dual, Math.abs(rd[j]));
      f += c[j] * x[j];
    }
    if (!Number.isFinite(mu + primal + dual)) return null;
    if (mu < GAP * (1 + Math.abs(f)) && primal < GAP * (1 + big) && dual < GAP) return { x, s, z, pass };
    mu /= pairs;
    for (let i = 0; i < n; i++) cells.fill(0, i * stride + i, i * stride + n);
    for (let i = 0; i < count; i++) {
      w[i] = equal[i] ? 1 / SOFT : z[i] / s[i];
      for (let t = start[i], e = start[i + 1]; t < e; t++) {
        const o = index[t] * stride;
        const v = w[i] * value[t];
        for (let u = t; u < e; u++) cells[o + index[u]] += v * value[u];
      }
    }
    for (let j = 0; j < n; j++) cells[j * stride + j] += 1e-10;
    if (!factorDense(n)) return null;
    for (let i = 0; i < count; i++) rc[i] = -s[i] * z[i];
    direction();
    let ahead = 0;
    for (let i = 0; i < count; i++) if (!equal[i]) ahead += (s[i] + step[0] * ds[i]) * (z[i] + step[1] * dz[i]);
    const ratio = ahead / pairs / mu;
    const aim = ratio * ratio * ratio * mu;
    for (let i = 0; i < count; i++) rc[i] = aim - s[i] * z[i] - ds[i] * dz[i];
    direction();
    const a = Math.min(1, SHRINK * step[0]);
    const b = Math.min(1, SHRINK * step[1]);
    for (let j = 0; j < n; j++) x[j] += a * dx[j];
    for (let i = 0; i < count; i++) {
      s[i] += a * ds[i];
      z[i] += b * dz[i];
    }
  }
  return null;
}

function likely(G, s, z) {
  const { n, m, count, start, index, equal } = G;
  const held = new Int32Array(n).fill(-1);
  let total = 0;
  for (let i = m; i < count; i++) if (z[i] > s[i] && held[index[start[i]]] < 0) {
    held[index[start[i]]] = i;
    total++;
  }
  const kept = [];
  for (let i = 0; i < m; i++) if (equal[i] || z[i] > s[i]) kept.push(i);
  return total + kept.length === n ? { held, kept, loose: [] } : null;
}

function independent(G, s, z) {
  const { n, m, count, start, index, value, equal } = G;
  const held = new Int32Array(n).fill(-1);
  for (let i = m; i < count; i++) if (z[i] > s[i] && held[index[start[i]]] < 0) held[index[start[i]]] = i;
  const place = new Int32Array(n).fill(-1);
  const names = [];
  for (let j = 0; j < n; j++) if (held[j] < 0) {
    place[j] = names.length;
    names.push(j);
  }
  const width = names.length;
  const list = [];
  for (let i = 0; i < m; i++) if (equal[i] || z[i] > s[i]) list.push(i);
  list.sort((a, b) => equal[b] - equal[a] || z[b] - z[a] || a - b);
  const kept = [];
  const lines = [];
  const pivots = [];
  const taken = new Uint8Array(width);
  for (const i of list) {
    if (kept.length === width) break;
    const line = new Float64Array(width);
    for (let t = start[i]; t < start[i + 1]; t++) if (place[index[t]] >= 0) line[place[index[t]]] = value[t];
    for (let k = 0; k < kept.length; k++) {
      const v = line[pivots[k]];
      if (v === 0) continue;
      const other = lines[k];
      for (let q = 0; q < width; q++) line[q] -= v * other[q];
      line[pivots[k]] = 0;
    }
    let at = -1;
    let most = 1e-9;
    for (let q = 0; q < width; q++) if (!taken[q] && Math.abs(line[q]) > most) {
      most = Math.abs(line[q]);
      at = q;
    }
    if (at < 0) continue;
    const v = line[at];
    for (let q = 0; q < width; q++) line[q] /= v;
    taken[at] = 1;
    kept.push(i);
    lines.push(line);
    pivots.push(at);
  }
  return { held, kept, loose: names.filter((_, q) => !taken[q]) };
}

function columns(G) {
  const { n, m, start, index, value } = G;
  const size = start[m];
  const head = new Int32Array(n + 1);
  for (let t = 0; t < size; t++) head[index[t] + 1]++;
  for (let j = 0; j < n; j++) head[j + 1] += head[j];
  const next = head.slice();
  const rowOf = new Int32Array(size);
  const entry = new Float64Array(size);
  for (let i = 0; i < m; i++) for (let t = start[i]; t < start[i + 1]; t++) {
    const at = next[index[t]]++;
    rowOf[at] = i;
    entry[at] = value[t];
  }
  return { head, rowOf, entry };
}

function corner(G, c, found) {
  const guess = likely(G, found.s, found.z);
  return (guess && vertex(G, c, found, guess)) || vertex(G, c, found, independent(G, found.s, found.z));
}

function vertex(G, c, found, chosen) {
  const { n, m, count, start, index, value, rhs, equal, origin } = G;
  const { held, kept, loose } = chosen;
  if (loose.length > PUSHES) return null;
  const { head, rowOf, entry } = columns(G);
  const lu = createLU(n, start, index, value, head, rowOf, entry);
  const act = new Int32Array(n);
  const where = new Int32Array(n + m);
  const rule = new Int32Array(n).fill(-1);
  const x = Float64Array.from(found.x);
  let p = 0;
  for (let j = 0; j < n; j++) if (held[j] >= 0) {
    rule[p] = held[j];
    act[p++] = j;
  }
  for (const i of kept) {
    rule[p] = i;
    act[p++] = n + i;
  }
  const first = p;
  for (const j of loose) act[p++] = j;
  if (p !== n) return null;
  const temp = new Float64Array(n);
  const settle = () => {
    where.fill(-1);
    for (let k = 0; k < n; k++) where[act[k]] = k;
    if (!lu.factor(act, where)) return false;
    for (let k = 0; k < n; k++) temp[k] = rule[k] < 0 ? x[act[k]] : act[k] < n ? rhs[rule[k]] * value[start[rule[k]]] : rhs[rule[k]];
    lu.solve(temp, x);
    return true;
  };
  if (!settle()) return null;
  const move = new Float64Array(n);
  for (let k = first; k < n; k++) {
    temp.fill(0);
    temp[k] = 1;
    lu.solve(temp, move);
    let slope = 0;
    for (let j = 0; j < n; j++) slope += c[j] * move[j];
    let hit = -1;
    let far = Infinity;
    let sign = slope > 0 ? -1 : 1;
    for (let turn = 0; turn < 2 && hit < 0; turn++, sign = -sign) {
      if (turn && Math.abs(slope) > FEAS) return null;
      for (let i = 0; i < count; i++) {
        const rate = -sign * dot(G, i, move);
        if (equal[i] || rate <= 1e-7) continue;
        const room = Math.max(0, dot(G, i, x) - rhs[i]) / rate;
        if (room < far) {
          far = room;
          hit = i;
        }
      }
      if (hit >= 0) for (let j = 0; j < n; j++) x[j] += sign * far * move[j];
    }
    if (hit < 0) return null;
    rule[k] = hit;
    act[k] = hit < m ? n + hit : index[start[hit]];
    if (!settle()) return null;
  }
  for (let i = 0; i < count; i++) {
    const miss = rhs[i] - dot(G, i, x);
    if ((equal[i] ? Math.abs(miss) : miss) > FEAS * (1 + Math.abs(rhs[i]))) return null;
  }
  const y = new Float64Array(n);
  temp.set(c);
  lu.solveLeft(temp, y);
  let unique = true;
  for (let k = 0; k < n; k++) {
    if (equal[rule[k]]) continue;
    const v = act[k] < n ? y[k] * value[start[rule[k]]] : y[k];
    if (v < -FEAS) return null;
    if (v <= 1e-7) unique = false;
  }
  let f = 0;
  for (let j = 0; j < n; j++) f += c[j] * x[j];
  const tight = Array.from(rule, i => origin[i]);
  const basis = !tight.includes(-1) ? { tight, cols: Array.from({ length: n }, (_, j) => j) } : null;
  return { x: Array.from(x, v => (v === 0 ? 0 : v)), f, basis, unique };
}

export function solveInterior(form, box) {
  const { n, c } = form;
  if (box.broken || n < INTERIOR_FROM || n > INTERIOR_TO || box.wide.length < n) return nothing(0);
  for (let j = 0; j < n; j++) if (box.lo[j] > box.hi[j]) return nothing(0);
  let fill = 0;
  for (const i of box.wide) fill += form.rows[i].idx.length ** 2;
  if (fill > FILL) return nothing(0);
  const G = gather(form, box);
  const x = Float64Array.from({ length: n }, (_, j) => (Math.max(box.lo[j], -1e3) + Math.min(box.hi[j], 1e3)) / 2);
  const found = centre(G, c, x);
  if (!found) return nothing(PASSES);
  const end = corner(G, c, found);
  return end ? { status: 'optimal', ...end, iterations: found.pass, method: 'interior point, vertex checked' } : nothing(found.pass);
}
