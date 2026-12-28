const THRESHOLD = 0.1;
const TINY = 1e-11;
const GHOST = 1e-300;
const DENSE = 0.3;
const TIES = 4;

const grown = (a, need) => {
  if (need <= a.length) return a;
  const b = new a.constructor(Math.max(need, a.length * 2));
  b.set(a);
  return b;
};

export function createLU(n, start, index, value, head, rowOf, entry) {
  const pr = new Int32Array(n);
  const pc = new Int32Array(n);
  const pv = new Float64Array(n);
  const lp = new Int32Array(n + 1);
  const up = new Int32Array(n + 1);
  let li = new Int32Array(8 * n + 16);
  let lx = new Float64Array(8 * n + 16);
  let ui = new Int32Array(8 * n + 16);
  let ux = new Float64Array(8 * n + 16);
  let ln = 0;
  let un = 0;
  let etas = 0;
  let en = 0;
  const ep = [0];
  const er = [];
  const ev = [];
  let ei = new Int32Array(16 * n + 16);
  let ex = new Float64Array(16 * n + 16);
  const local = new Int32Array(n);
  let room = 0;
  let A, ri, ci, rc, cc, slotOf, colOf, liveR, liveC;

  const reserve = k => {
    if (k <= room) return;
    room = Math.min(n, Math.max(k, room * 2, 32));
    A = new Float64Array(room * room);
    ri = new Int32Array(room * room);
    ci = new Int32Array(room * room);
    rc = new Int32Array(room);
    cc = new Int32Array(room);
    slotOf = new Int32Array(room);
    colOf = new Int32Array(room);
    liveR = new Int32Array(room);
    liveC = new Int32Array(room);
  };
  const drop = (list, count, line, item) => {
    const o = line * room;
    const last = o + --count[line];
    let t = o;
    while (list[t] !== item) t++;
    list[t] = list[last];
  };

  function factor(act, where) {
    let s = 0;
    let k = 0;
    ln = 0;
    un = 0;
    etas = 0;
    en = 0;
    for (let p = 0; p < n; p++) if (act[p] >= n) k++;
    reserve(k);
    let free = 0;
    for (let j = 0; j < n; j++) {
      const p = where[j];
      if (p < 0) {
        if (free === k) return false;
        local[j] = free;
        cc[free] = 0;
        colOf[free++] = j;
        continue;
      }
      local[j] = -1;
      const need = ln + head[j + 1] - head[j];
      li = grown(li, need);
      lx = grown(lx, need);
      pr[s] = p;
      pc[s] = j;
      pv[s] = 1;
      for (let t = head[j]; t < head[j + 1]; t++) {
        const at = where[n + rowOf[t]];
        if (at < 0) continue;
        li[ln] = at;
        lx[ln++] = entry[t];
      }
      s++;
      lp[s] = ln;
      up[s] = 0;
    }
    if (free !== k) return false;
    let count = 0;
    let r = 0;
    for (let p = 0; p < n; p++) {
      if (act[p] < n) continue;
      const i = act[p] - n;
      slotOf[r] = p;
      let c = 0;
      for (let t = start[i]; t < start[i + 1]; t++) {
        const j = local[index[t]];
        if (j < 0) continue;
        A[r * room + j] = value[t];
        ri[r * room + c++] = j;
        ci[j * room + cc[j]++] = r;
      }
      rc[r] = c;
      count += c;
      r++;
    }
    const wipe = () => {
      for (let i = 0; i < k; i++) A.fill(0, i * room, i * room + k);
      return false;
    };
    for (let i = 0; i < k; i++) {
      liveR[i] = i;
      liveC[i] = i;
    }
    let rows = k;
    let cols = k;
    while (rows > 0) {
      if (rows > 8 && count > DENSE * rows * rows) break;
      let low = Infinity;
      for (let t = 0; t < cols; t++) if (cc[liveC[t]] < low) low = cc[liveC[t]];
      if (low === 0) return wipe();
      let pi = -1;
      let pj = -1;
      let cost = Infinity;
      let size = 0;
      let tried = 0;
      for (let t = 0; t < cols && tried < TIES; t++) {
        const j = liveC[t];
        if (cc[j] !== low) continue;
        tried++;
        let big = 0;
        for (let u = j * room, e = u + low; u < e; u++) big = Math.max(big, Math.abs(A[ci[u] * room + j]));
        if (big < TINY) continue;
        for (let u = j * room, e = u + low; u < e; u++) {
          const i = ci[u];
          const v = Math.abs(A[i * room + j]);
          if (v < THRESHOLD * big) continue;
          const w = (rc[i] - 1) * (low - 1);
          if (w < cost || (w === cost && v > size)) {
            cost = w;
            size = v;
            pi = i;
            pj = j;
          }
        }
      }
      if (pi < 0) break;
      const base = pi * room;
      const pivot = A[base + pj];
      drop(ri, rc, pi, pj);
      drop(ci, cc, pj, pi);
      A[base + pj] = 0;
      const wide = rc[pi];
      count -= wide + 1;
      for (let t = 0; t < wide; t++) drop(ci, cc, ri[base + t], pi);
      li = grown(li, ln + cc[pj]);
      lx = grown(lx, ln + cc[pj]);
      for (let u = pj * room, e = u + cc[pj]; u < e; u++) {
        const i = ci[u];
        const o = i * room;
        const f = A[o + pj] / pivot;
        A[o + pj] = 0;
        drop(ri, rc, i, pj);
        count--;
        li[ln] = slotOf[i];
        lx[ln++] = f;
        for (let t = 0; t < wide; t++) {
          const j = ri[base + t];
          const old = A[o + j];
          if (old === 0) {
            ri[o + rc[i]++] = j;
            ci[j * room + cc[j]++] = i;
            count++;
          }
          A[o + j] = old - f * A[base + j] || GHOST;
        }
      }
      ui = grown(ui, un + wide);
      ux = grown(ux, un + wide);
      for (let t = 0; t < wide; t++) {
        const j = ri[base + t];
        ui[un] = colOf[j];
        ux[un++] = A[base + j];
        A[base + j] = 0;
      }
      pr[s] = slotOf[pi];
      pc[s] = colOf[pj];
      pv[s] = pivot;
      s++;
      lp[s] = ln;
      up[s] = un;
      for (let t = 0; t < rows; t++) if (liveR[t] === pi) { liveR[t] = liveR[--rows]; break; }
      for (let t = 0; t < cols; t++) if (liveC[t] === pj) { liveC[t] = liveC[--cols]; break; }
    }
    if (rows > 0 && !tail(s, rows)) return wipe();
    return true;
  }

  function tail(s, r) {
    const D = new Float64Array(r * r);
    const order = new Int32Array(r);
    for (let i = 0; i < r; i++) {
      order[i] = i;
      const o = liveR[i] * room;
      for (let j = 0; j < r; j++) {
        D[i * r + j] = A[o + liveC[j]];
        A[o + liveC[j]] = 0;
      }
    }
    li = grown(li, ln + r * r);
    lx = grown(lx, ln + r * r);
    ui = grown(ui, un + r * r);
    ux = grown(ux, un + r * r);
    for (let d = 0; d < r; d++) {
      let at = d;
      let big = 0;
      for (let i = d; i < r; i++) {
        const v = Math.abs(D[order[i] * r + d]);
        if (v > big) {
          big = v;
          at = i;
        }
      }
      if (big < TINY) return false;
      const row = order[at];
      order[at] = order[d];
      order[d] = row;
      const o = row * r;
      const pivot = D[o + d];
      for (let i = d + 1; i < r; i++) {
        const q = order[i] * r;
        const v = D[q + d];
        if (v === 0) continue;
        const f = v / pivot;
        li[ln] = slotOf[liveR[order[i]]];
        lx[ln++] = f;
        for (let j = d + 1; j < r; j++) D[q + j] -= f * D[o + j];
      }
      for (let j = d + 1; j < r; j++) {
        if (D[o + j] === 0) continue;
        ui[un] = colOf[liveC[j]];
        ux[un++] = D[o + j];
      }
      pr[s] = slotOf[liveR[row]];
      pc[s] = colOf[liveC[d]];
      pv[s] = pivot;
      s++;
      lp[s] = ln;
      up[s] = un;
    }
    return true;
  }

  function solve(b, out) {
    for (let e = etas - 1; e >= 0; e--) {
      let v = b[er[e]];
      for (let t = ep[e], z = ep[e + 1]; t < z; t++) v -= ex[t] * b[ei[t]];
      b[er[e]] = v / ev[e];
    }
    for (let s = 0; s < n; s++) {
      const v = b[pr[s]];
      if (v !== 0) for (let t = lp[s], z = lp[s + 1]; t < z; t++) b[li[t]] -= lx[t] * v;
    }
    for (let s = n - 1; s >= 0; s--) {
      let v = b[pr[s]];
      for (let t = up[s], z = up[s + 1]; t < z; t++) v -= ux[t] * out[ui[t]];
      out[pc[s]] = v === 0 ? 0 : v / pv[s];
    }
  }

  function solveLeft(c, out) {
    for (let s = 0; s < n; s++) {
      const v = c[pc[s]] / pv[s];
      out[pr[s]] = v;
      if (v !== 0) for (let t = up[s], z = up[s + 1]; t < z; t++) c[ui[t]] -= ux[t] * v;
    }
    for (let s = n - 1; s >= 0; s--) {
      let v = out[pr[s]];
      for (let t = lp[s], z = lp[s + 1]; t < z; t++) v -= lx[t] * out[li[t]];
      out[pr[s]] = v;
    }
    for (let e = 0; e < etas; e++) {
      const v = out[er[e]] / ev[e];
      out[er[e]] = v;
      if (v !== 0) for (let t = ep[e], z = ep[e + 1]; t < z; t++) out[ei[t]] -= ex[t] * v;
    }
  }

  function replace(p, beta, nz, count) {
    ei = grown(ei, en + count);
    ex = grown(ex, en + count);
    for (let t = 0; t < count; t++) {
      const i = nz[t];
      if (i === p) continue;
      ei[en] = i;
      ex[en++] = beta[i];
    }
    er[etas] = p;
    ev[etas] = beta[p];
    ep[++etas] = en;
  }

  return { factor, solve, solveLeft, replace, get etas() { return etas; }, get heavy() { return etas >= 100 || en > 1.5 * (ln + un) + 4 * n; } };
}
