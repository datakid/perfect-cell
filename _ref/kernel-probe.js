import { boxOf } from '../src/engine/solvers/lp/boxed.js';
import { createLU } from '../src/engine/solvers/lp/lu.js';

export const T = { refine: 0, refines: 0, price: 0, left: 0, ratio: 0, dir: 0, tau: 0, vars: 0, rows: 0, beta: 0, dirs: 0, pivots: 0, flips: 0 };

const DROP = 1e-9;
const WEAK = 1e-7;
const FEAS = 1e-9;
const DRIFT = 1e-7;
const LOWER = 1;
const UPPER = -1;
const FIXED = 0;
const LOOSE = 2;

const nothing = (status, iterations = 0) => ({ status, x: null, f: null, basis: null, iterations });

export function solveKernel(form, box = boxOf(form), chunk = Infinity) {
  const { n, rows, c } = form;
  const { wide } = box;
  const m = wide.length;
  const total = n + m;
  if (box.broken) return nothing('infeasible');
  const low = new Float64Array(total).fill(-Infinity);
  const high = new Float64Array(total).fill(Infinity);
  for (let j = 0; j < n; j++) {
    low[j] = box.lo[j];
    high[j] = box.hi[j];
    if (low[j] > high[j] + FEAS * (1 + Math.abs(high[j]))) return nothing('infeasible');
  }
  let size = 0;
  for (const i of wide) size += rows[i].idx.length;
  const start = new Int32Array(m + 1);
  const index = new Int32Array(size);
  const value = new Float64Array(size);
  const head = new Int32Array(n + 1);
  const weight = new Float64Array(total).fill(1);
  let fill = 0;
  for (let k = 0; k < m; k++) {
    const r = rows[wide[k]];
    let w = 0;
    for (let t = 0; t < r.idx.length; t++) {
      const v = r.val[t];
      index[fill] = r.idx[t];
      value[fill++] = v;
      head[r.idx[t] + 1]++;
      w += v * v;
    }
    weight[n + k] = w;
    start[k + 1] = fill;
    if (r.op !== '<') low[n + k] = r.b;
    if (r.op !== '>') high[n + k] = r.b;
  }
  for (let j = 0; j < n; j++) head[j + 1] += head[j];
  const next = head.slice();
  const rowOf = new Int32Array(size);
  const entry = new Float64Array(size);
  for (let k = 0; k < m; k++) {
    for (let t = start[k]; t < start[k + 1]; t++) {
      const at = next[index[t]]++;
      rowOf[at] = k;
      entry[at] = value[t];
    }
  }
  const act = new Int32Array(n);
  const side = new Int8Array(n);
  const where = new Int32Array(total).fill(-1);
  const y = Float64Array.from(c);
  const x = new Float64Array(n);
  const ax = new Float64Array(m);
  const bound = p => (side[p] === LOOSE ? 0 : side[p] === UPPER ? high[act[p]] : low[act[p]]);
  for (let j = 0; j < n; j++) {
    const below = low[j] > -Infinity;
    const above = high[j] < Infinity;
    if ((c[j] > 0 && !below) || (c[j] < 0 && !above)) return nothing('open');
    act[j] = j;
    where[j] = j;
    side[j] = below && above && low[j] >= high[j] ? FIXED : c[j] > 0 ? LOWER : c[j] < 0 ? UPPER : below ? LOWER : above ? UPPER : LOOSE;
    x[j] = bound(j);
  }
  const lu = createLU(n, start, index, value, head, rowOf, entry);
  const temp = new Float64Array(n);
  const fix = new Float64Array(n);
  const activity = () => {
    for (let k = 0; k < m; k++) {
      let s = 0;
      for (let t = start[k]; t < start[k + 1]; t++) s += value[t] * x[index[t]];
      ax[k] = s;
    }
  };
  const refine = () => {
    if (!lu.factor(act, where)) return Infinity;
    let worst = 0;
    for (let p = 0; p < n; p++) if (act[p] < n) x[act[p]] = bound(p);
    activity();
    for (let p = 0; p < n; p++) {
      temp[p] = 0;
      if (act[p] < n) continue;
      const h = bound(p);
      temp[p] = h - ax[act[p] - n];
      worst = Math.max(worst, Math.abs(temp[p]) / (1 + Math.abs(h)));
    }
    if (worst > 0) {
      lu.solve(temp, fix);
      for (let j = 0; j < n; j++) if (where[j] < 0) x[j] += fix[j];
      activity();
    }
    temp.set(c);
    for (let p = 0; p < n; p++) {
      const a = act[p];
      if (a < n) temp[a] -= y[p];
      else for (let t = start[a - n]; t < start[a - n + 1]; t++) temp[index[t]] -= value[t] * y[p];
    }
    lu.solveLeft(temp, fix);
    for (let p = 0; p < n; p++) y[p] += fix[p];
    return worst;
  };
  if (!lu.factor(act, where)) return nothing('limit');
  activity();
  const beta = new Float64Array(n);
  const dir = new Float64Array(n);
  const tau = new Float64Array(n);
  const dx = new Float64Array(n);
  const flip = new Float64Array(n);
  const nz = new Int32Array(n);
  const cand = new Int32Array(n);
  const pace = new Float64Array(n);
  const turned = new Int32Array(n);
  const live = new Int32Array(m);
  const on = new Uint8Array(m);
  let kept = 0;
  const admit = () => {
    const list = [];
    for (let i = 0; i < m; i++) {
      if (on[i]) continue;
      const v = ax[i];
      const miss = Math.max(low[n + i] - v, v - high[n + i]);
      if (miss > FEAS * (1 + Math.abs(v))) list.push([miss * miss / weight[n + i], i]);
    }
    list.sort((p, q) => q[0] - p[0] || p[1] - q[1]);
    const size = Math.min(list.length, chunk);
    for (let k = 0; k < size; k++) {
      const i = list[k][1];
      on[i] = 1;
      live[kept++] = i;
      temp.fill(0);
      for (let t = start[i]; t < start[i + 1]; t++) temp[index[t]] = value[t];
      lu.solveLeft(temp, beta);
      let w = 0;
      for (let p = 0; p < n; p++) w += beta[p] * beta[p];
      weight[n + i] = Math.max(w, 1e-8);
    }
    T.live = kept;
    if (size) T.rounds = (T.rounds || 0) + 1;
    return size;
  };
  admit();
  const limit = 20 * total + 1000;
  let settled = 0;
  for (let it = 0; it < limit; it++) {
    let t0 = performance.now(), t1 = t0;
    if (lu.heavy) { T.refines++; if (refine() > 1e-5) return nothing('limit', it); }
    t1 = performance.now(); T.refine += t1 - t0; t0 = t1;
    let q = -1;
    let best = 0;
    for (let a = 0; a < n; a++) {
      if (where[a] >= 0) continue;
      const v = x[a];
      const under = low[a] - v;
      const over = v - high[a];
      const miss = under > over ? under : over;
      if (miss > FEAS && miss > FEAS * (1 + Math.abs(v)) && miss * miss > best * weight[a]) {
        best = miss * miss / weight[a];
        q = a;
      }
    }
    for (let e = 0; e < kept; e++) {
      const i = live[e];
      const a = n + i;
      const v = ax[i];
      const under = low[a] - v;
      const over = v - high[a];
      const miss = under > over ? under : over;
      if (miss > FEAS && where[a] < 0 && miss > FEAS * (1 + Math.abs(v)) && miss * miss > best * weight[a]) {
        best = miss * miss / weight[a];
        q = a;
      }
    }
    t1 = performance.now(); T.price += t1 - t0; t0 = t1;
    if (q < 0) {
      activity();
      if (admit()) continue;
      if (settled < 3) {
        settled++;
        if (refine() === Infinity) return nothing('limit', it);
        continue;
      }
      return finish(it);
    }
    const here = q < n ? x[q] : ax[q - n];
    const up = low[q] - here > here - high[q] ? 1 : -1;
    let need = up > 0 ? low[q] - here : here - high[q];
    temp.fill(0);
    if (q < n) temp[q] = 1;
    else for (let t = start[q - n]; t < start[q - n + 1]; t++) temp[index[t]] = value[t];
    lu.solveLeft(temp, beta);
    t1 = performance.now(); T.left += t1 - t0; t0 = t1;
    let count = 0;
    let choices = 0;
    let norm = 0;
    let leave = -1;
    for (let p = 0; p < n; p++) {
      const v = beta[p];
      if (v === 0) continue;
      if (v < 1e-13 && v > -1e-13) {
        beta[p] = 0;
        continue;
      }
      nz[count++] = p;
      norm += v * v;
      if (side[p] === LOOSE) {
        if (Math.abs(v) > DROP && (leave < 0 || Math.abs(v) > Math.abs(beta[leave]))) leave = p;
      } else {
        const g = up * side[p] * v;
        if (g > DROP) {
          pace[p] = g;
          cand[choices++] = p;
        }
      }
    }
    let step = 0;
    let flips = 0;
    while (leave < 0) {
      let top = Infinity;
      for (let t = 0; t < choices; t++) {
        const p = cand[t];
        top = Math.min(top, (Math.max(side[p] * y[p], 0) + 1e-10) / pace[p]);
      }
      if (top === Infinity) {
        if (lu.etas === 0) return nothing('infeasible', it);
        break;
      }
      let pick = -1;
      for (let t = 0; t < choices; t++) {
        const p = cand[t];
        if (Math.max(side[p] * y[p], 0) / pace[p] <= top && (pick < 0 || pace[p] > pace[cand[pick]])) pick = t;
      }
      const p = cand[pick];
      const width = high[act[p]] - low[act[p]];
      if (need - pace[p] * width > FEAS) {
        need -= pace[p] * width;
        if (!flips) flip.fill(0);
        flip[p] = side[p] * width;
        side[p] = -side[p];
        turned[flips++] = p;
        cand[pick] = cand[--choices];
        continue;
      }
      leave = p;
      step = Math.max(side[p] * y[p], 0) / pace[p];
    }
    t1 = performance.now(); T.ratio += t1 - t0; t0 = t1;
    const pivot = leave < 0 ? 0 : beta[leave];
    let sound = Math.abs(pivot) >= WEAK;
    if (sound) {
      temp.fill(0);
      temp[leave] = 1;
      lu.solve(temp, dir);
      let check = 0;
      if (q < n) check = dir[q];
      else for (let t = start[q - n]; t < start[q - n + 1]; t++) check += value[t] * dir[index[t]];
      sound = Math.abs(check - pivot) <= DRIFT * (1 + Math.abs(pivot));
    }
    if (!sound) {
      for (let t = 0; t < flips; t++) side[turned[t]] = -side[turned[t]];
      if (lu.etas === 0 || refine() > 1e-5) return nothing('limit', it);
      continue;
    }
    settled = 0;
    t1 = performance.now(); T.dir += t1 - t0; t0 = t1;
    T.pivots++;
    T.beta += count;
    for (let j = 0; j < n; j++) if (dir[j] !== 0) T.dirs++;
    if (flips) T.flips++;
    const move = up * need / pivot;
    if (flips) {
      lu.solve(flip, dx);
      for (let j = 0; j < n; j++) dx[j] += dir[j] * move;
    }
    temp.set(beta);
    lu.solve(temp, tau);
    t1 = performance.now(); T.tau += t1 - t0; t0 = t1;
    const slide = up * step;
    if (slide !== 0) for (let t = 0; t < count; t++) y[nz[t]] -= slide * beta[nz[t]];
    y[leave] = slide;
    lu.replace(leave, beta, nz, count);
    const invert = 1 / pivot;
    const span = norm + 1;
    for (let j = 0; j < n; j++) {
      const d = dir[j];
      x[j] += flips ? dx[j] : d * move;
      if (d === 0 || where[j] >= 0) continue;
      const k = d * invert;
      weight[j] = Math.max(weight[j] - 2 * k * tau[j] + k * k * span, k * k, 1e-8);
    }
    t1 = performance.now(); T.vars += t1 - t0; t0 = t1;
    for (let e = 0; e < kept; e++) {
      const i = live[e];
      const end = start[i + 1];
      let g = 0;
      let h = 0;
      for (let t = start[i]; t < end; t++) {
        const j = index[t];
        g += value[t] * dir[j];
        h += value[t] * tau[j];
      }
      if (flips) {
        let s = 0;
        for (let t = start[i]; t < end; t++) s += value[t] * dx[index[t]];
        ax[i] += s;
      } else ax[i] += g * move;
      if (g === 0) continue;
      const k = g * invert;
      const w = weight[n + i] - 2 * k * h + k * k * span;
      const least = k * k > 1e-8 ? k * k : 1e-8;
      weight[n + i] = w > least ? w : least;
    }
    t1 = performance.now(); T.rows += t1 - t0;
    const gone = act[leave];
    weight[gone] = Math.max(span * invert * invert - 1, 1e-8);
    where[gone] = -1;
    where[q] = leave;
    act[leave] = q;
    side[leave] = low[q] === high[q] ? FIXED : up > 0 ? LOWER : UPPER;
    if (q < n) x[q] = bound(leave);
  }
  return nothing('limit', limit);

  function finish(it) {
    let f = 0;
    let unique = true;
    const tight = [];
    const free = new Set();
    for (let p = 0; p < n; p++) {
      const a = act[p];
      if ((side[p] === LOWER || side[p] === UPPER) && side[p] * y[p] < -1e-8) return nothing('limit', it);
      if (side[p] === LOOSE || (side[p] !== FIXED && Math.abs(y[p]) <= 1e-7)) unique = false;
      if (side[p] === LOOSE) free.add(a);
      else tight.push(a >= n ? wide[a - n] : side[p] === UPPER ? box.hiRow[a] : box.loRow[a]);
    }
    const cols = [];
    for (let j = 0; j < n; j++) {
      f += c[j] * x[j];
      if (!free.has(j)) cols.push(j);
    }
    return { status: 'optimal', x: Array.from(x, v => (v === 0 ? 0 : v)), f, basis: tight.includes(-1) ? null : { tight, cols }, unique, iterations: it };
  }
}
