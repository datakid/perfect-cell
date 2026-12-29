import { jacobian } from '../eval/forward.js';
import { gradient } from '../eval/reverse.js';
import { residual } from '../audit/residual.js';
import { note } from '../notes.js';
import { BUDGET } from '../constants.js';
import { auglag, viol } from './auglag.js';
import { lm } from './lm.js';
import { descend, levelsOff } from './finish.js';
import { polish } from './numeric.js';
import { numericProofs, BOXED_WORK } from './numeric-proofs.js';
import { boxedAnswer } from './box-search.js';

const ROUGH = new Set(['abs', 'min', 'max', 'floor', 'ceil', 'round', 'sign', 'if$']);
const smooth = n => !n || typeof n !== 'object' || (!(n.t === 'call' && ROUGH.has(n.fn)) && [n.a, n.b, ...(n.args || [])].every(smooth));

export function numericPath(M, R, fin) {
  const n = M.unk.length, T = M.tol, sz = M.names.length + M.cons.length + 1;
  const nh = M.cons.filter(c => c.op === '=').length, cap = M.ints.length ? BUDGET.whole : BUDGET.start;
  const steep = !M.ints.length && [M.obj?.ast, ...M.cons.flatMap(k => [k.la, k.ra]), ...M.defs.map(d => d.ast)].every(smooth);
  const mkC = (lo, hi) => {
    const C = x => {
      R.work += sz;
      if (R.work >= R.next) R.beat();
      const E = M.run(x), h = [], g = [];
      for (const c of M.cons) { const v = (c.l(E) - c.r(E)) * c.s; c.op === '=' ? h.push(v) : g.push(c.op === '<' ? v : -v); }
      for (let i = 0; i < n; i++) { if (lo[i] > -Infinity) g.push(lo[i] - x[i]); if (hi[i] < Infinity) g.push(x[i] - hi[i]); }
      const f = M.obj ? M.obj.sign * M.obj.f(E) * M.sf : 0;
      return { h, g, f, ok: isFinite(f) && h.every(isFinite) && g.every(isFinite) };
    };
    const E = x => C(x);
    E.d = x => {
      R.work += Math.max(1, n - 1) * sz;
      if (R.work >= R.next) R.beat();
      const c = C(x), J = M.cons.length ? jacobian(M, x) : null, dh = [], dg = [], unit = (i, k) => { const e = new Array(n).fill(0); e[i] = k; return e; };
      for (const k of M.cons) { const r = J.row(k.la, k.ra, k.s); if (k.op === '=') dh.push(Array.from(r.g)); else dg.push(Array.from(r.g, v => (k.op === '<' ? v : -v))); }
      for (let i = 0; i < n; i++) { if (lo[i] > -Infinity) dg.push(unit(i, -1)); if (hi[i] < Infinity) dg.push(unit(i, 1)); }
      const df = M.obj ? gradient(M, x, M.obj.ast).g.map(v => v * M.obj.sign * M.sf) : new Array(n).fill(0);
      const rows = [...dh, ...dg, df];
      return { ...c, dh, dg, df, ok: c.ok && rows.every(r => r.every(isFinite)) };
    };
    C.exact = E;
    return C;
  };
  const starts = (k, lo, hi, seed) => {
    let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, clamp = (v, i) => Math.min(hi[i], Math.max(lo[i], v)), a = [seed.map(clamp)];
    for (let j = 1; j < k; j++) { const w = [1, 10, 100, 1000][j % 4] * (j > 8 ? 3 : 1); a.push(seed.map((g, i) => clamp(g + (rnd() * 2 - 1) * w, i))); }
    return a;
  };
  const far = (a, b) => a.some((v, i) => Math.abs(v - b[i]) > 1e-5 * (1 + Math.abs(v)));
  const relax = (lo, hi, k, seed, retries = 0) => {
    const C = mkC(lo, hi), ng = C(seed).g.length, w0 = R.work, sols = [], r0 = R.runs; let near = null, j = 0;
    const Cd = C.exact, tolA = Math.min(1e-9, T.feas / 10);
    const feasRows = z => { const c = C(z); return c.ok ? [...c.h, ...c.g.map(v => Math.max(0, v))] : [NaN]; };
    const feasJac = z => { const d = Cd.d(z); if (!d.ok) return null; const rows = [...d.dh, ...d.dg.map((r, i) => d.g[i] > 0 ? r : r.map(() => 0))]; return z.map((_, j) => rows.map(r => r[j])); };
    const attempt = (Cx, s0) => {
      let x, drift = false, unsettled = false;
      if (M.obj) { const r = auglag(Cx, s0, nh, ng, tolA); if (!r) return null; x = polish(Cx, r.x); drift = r.drift; unsettled = !!r.unsettled; }
      else x = lm(feasRows, s0, 90, Cx.d ? feasJac : null);
      const c = x && C(x);
      return c && c.ok ? { x, f: c.f, v: viol(c), drift, unsettled } : null;
    };
    const failed = [];
    for (const s0 of starts(k, lo, hi, seed)) {
      if (j++ && (R.work - w0 > cap || R.work > R.limit)) {
        if (R.work > R.limit) R.stopped ??= 'multi-start search';
        break;
      }
      R.runs++;
      const q = attempt(steep ? Cd : C, s0), v = q ? q.v : Infinity;
      if (v > T.feas) failed.push({ s0, v });
      if (!q) continue;
      if (!near || q.v < near.v) near = q;
      if (q.v <= T.feas) sols.push(q);
    }
    for (const f of failed.sort((a, b) => a.v - b.v).slice(0, retries)) {
      if (sols.length) break;
      const q = attempt(Cd, f.s0);
      if (!q) continue;
      if (!near || q.v < near.v) near = q;
      if (q.v <= T.feas) sols.push(q);
    }
    if (!sols.length) return { ...(near || { x: seed, f: 0, v: Infinity, drift: false }), ok: false, alts: [] };
    if (M.obj) {
      sols.sort((a, b) => a.f - b.f);
      const level = sols[0].f + 1e-9 * (1 + Math.abs(sols[0].f)), before = (a, b) => { const i = a.findIndex((v, k) => Math.abs(v - b[k]) > 1e-5 * (1 + Math.abs(v))); return i >= 0 && a[i] < b[i]; };
      const first = sols.filter(q => q.f <= level).reduce((a, b) => (before(b.x, a.x) ? b : a));
      sols.sort((a, b) => (a === first ? -1 : b === first ? 1 : 0));
    }
    const alts = [];
    if (!M.obj && nh >= n) for (const q of sols.slice(1)) if (alts.length < 5 && far(q.x, sols[0].x) && alts.every(a => far(a.x, q.x))) alts.push(q);
    return { ...sols[0], ok: true, alts, tried: R.runs - r0, agree: sols.filter(q => Math.abs(q.f - sols[0].f) <= 1e-6 * (1 + Math.abs(sols[0].f))).length };
  };
  const inf = v => Array(n).fill(v);
  const root = relax(inf(-Infinity), inf(Infinity), M.obj ? (n <= 2 ? 8 : 5) : (n === 1 ? 40 : n <= 3 ? 20 : 10), M.g0, R.proof ? 0 : 3);
  if (R.proof && !M.ints.length && root.ok) { R.proof = null; R.legacy = null; }
  let res = root;
  if (M.ints.length && root.ok && !root.drift && !R.proof) {
    let best = null; const wb = R.work;
    const bb = (lo, hi, r) => {
      if (R.work > R.limit) R.stopped ??= 'branch and bound';
      if (R.nodes++ > 80 || R.work - wb > BUDGET.tree || R.work > R.limit) return;
      if (!r.ok || (best && (!M.obj || r.f >= best.f - 1e-9))) return;
      const i = M.ints.find(j => Math.abs(r.x[j] - Math.round(r.x[j])) > T.whole);
      if (i === undefined) { M.ints.forEach(j => r.x[j] = Math.round(r.x[j])); best = r; return; }
      const fl = Math.floor(r.x[i]), dn = [lo, hi.slice()], up = [lo.slice(), hi];
      dn[1][i] = fl; up[0][i] = fl + 1;
      for (const [l, h] of r.x[i] - fl < .5 ? [dn, up] : [up, dn]) bb(l, h, relax(l, h, 2, r.x));
    };
    bb(inf(-Infinity), inf(Infinity), root);
    res = best || { ...root, ok: false, drift: false };
    R.notes.push(best ? note('N_WHOLE_FOUND', 'Whole numbers found by branch and bound across ' + R.nodes + ' sub-problems.') : note('N_WHOLE_NONE', 'Feasible with fractions. No whole-number answer found.'));
  }
  let level = null;
  if (M.obj && res.ok && !M.ints.length && !R.proof && R.work <= R.limit) {
    const C = mkC(inf(-Infinity), inf(Infinity)), halt = () => R.work > R.limit;
    level = levelsOff(C, res.x, M.g0, { sf: M.sf, feas: T.feas });
    if (level) res = { ...res, x: level.x, drift: false, unsettled: false };
    else if (steep) {
      res = descend(C, res, { nh, ng: C(res.x).g.length, sf: M.sf, feas: T.feas, tol: Math.min(1e-9, T.feas / 10), halt });
      if (halt()) R.stopped ??= 'final descent';
    }
  }
  const C0 = M.obj && res.ok && !res.drift ? mkC(inf(-Infinity), inf(Infinity)) : null, f0 = C0 && C0(res.x).ok ? C0(res.x).f : NaN;
  if (C0 && Number.isFinite(f0)) {
    const C = C0;
    let witness = null;
    for (let k = 1; k <= 3; k++) {
      const target = f0 - 0.5 * 10 ** (3 * k) * (1 + Math.abs(f0));
      const Rr = z => { const c = C(z); return c.ok ? [...c.h, ...c.g.map(v => Math.max(0, v)), Math.max(0, c.f - target)] : [NaN]; };
      const Jr = z => {
        const d = C.exact.d(z);
        if (!d.ok) return null;
        const rows = [...d.dh, ...d.dg.map((r, i) => d.g[i] > 0 ? r : r.map(() => 0)), d.df.map(v => d.f > target ? v : 0)];
        return z.map((_, j) => rows.map(r => r[j]));
      };
      const e = 10 ** (3 * k), moves = [];
      res.x.forEach((v, j) => { for (const w of [v + e * (1 + Math.abs(v)), v - e * (1 + Math.abs(v)), v / e, -v / e]) { const z = res.x.slice(); z[j] = w; moves.push(z); } });
      const good = z => { const c = z && C(z); return !!c && c.ok && c.f <= target + T.audit * (1 + Math.abs(target)) && residual(M, z) <= T.audit; };
      let hit = moves.find(good) || null;
      for (const s0 of hit ? [] : [res.x]) {
        R.work += sz;
        if (R.work >= R.next) R.beat();
        const x = lm(Rr, s0, 25, Jr);
        if (good(x)) { hit = x; break; }
      }
      if (!hit) { witness = null; break; }
      witness = hit;
    }
    if (witness) { res = { ...res, x: witness, drift: true }; level = null; }
  }
  R.alts = res.alts || [];
  R.method = (M.obj ? 'augmented Lagrangian + BFGS' : 'Levenberg–Marquardt') + (M.ints.length ? ' + branch & bound' : '');
  if (res.ok && M.obj && !M.ints.length) R.notes.push(note('N_STARTS_AGREE', res.agree + ' of ' + res.tried + ' starting points reached this value.'));
  if (res.ok && res.unsettled && !res.drift) R.notes.push(note('N_UNSETTLED', 'The search ran out of steps while still moving. A better value may exist.'));
  if (R.proof) R.notes.push(note(R.proof.startsWith('Feasible') ? 'N_PROOF_FRACTIONS' : 'N_PROOF_CONTRADICT', R.proof));
  if (res.ok && !M.obj && nh < n && !M.ints.length && !R.proof) R.notes.push(note('N_UNDERDETERMINED', n + ' unknowns, ' + nh + ' equation' + (nh === 1 ? '' : 's') + ': many answers fit. Showing the one nearest the start.'));
  const status = R.proof || !res.ok ? 'infeasible' : res.drift ? 'unbounded' : M.obj ? 'optimal' : 'solved';
  const boxed = M.obj && (status !== 'optimal' || res.unsettled) && !R.proof && !M.ints.length && nh === 0 ? boxedAnswer(M, R) : null;
  if (boxed) {
    R.alts = [];
    R.runs += boxed.tried;
    R.method = 'projected gradient inside the box';
    R.notes = R.notes.filter(n => n.code !== 'N_STARTS_AGREE' && n.code !== 'N_UNSETTLED');
    R.notes.push(note('N_STARTS_AGREE', boxed.agree + ' of ' + boxed.tried + ' starting points reached this value.'));
    R.found = () => numericProofs(M, 'optimal', boxed.x, BOXED_WORK);
    return fin('optimal', boxed.x);
  }
  if (level && status === 'optimal') {
    R.level = M.obj.sign * level.f / M.sf + 0;
    R.notes = R.notes.filter(k => k.code !== 'N_STARTS_AGREE');
    return fin(status, res.x);
  }
  R.found = () => numericProofs(M, status, res.x);
  return fin(status, res.x);
}
