import { makeResult } from './result.js';
import { certify } from './audit/certify.js';
import { jacobian } from './eval/forward.js';
import { gradient } from './eval/reverse.js';
import { note } from './notes.js';
import { BUDGET, EXP } from './constants.js';
import { auglag, viol } from './solvers/auglag.js';
import { lm } from './solvers/lm.js';
import { linear, simplex } from './solvers/lp/tableau.js';
import { milp } from './solvers/milp.js';
import { polish } from './solvers/numeric.js';
import { meterWork, Budget } from './budget.js';
import { exactProblem, exactQuadratic, solveExact, certificateOf, proveWhole } from './solvers/lp/exact.js';
import { solveQP } from './solvers/qp.js';
import { findRoots } from './solvers/roots-sheet.js';
import { findGap, refine } from './solvers/gap-sheet.js';
import { Q } from './num/rational.js';
import { residual } from './audit/residual.js';
import { analyse } from './analysis/report.js';

const EXACT_WORK = 3e7;

const WHOLE_WORK = 2.5e6;
const WHOLE_NODES = 1000;

function quadraticProof(M, x) {
  const problem = exactQuadratic(M);
  if (!problem || problem.inexact) return null;
  try {
    const found = solveQP(problem, new Budget(EXACT_WORK), { guess: Array.from(x) });
    if (found.status !== 'optimal') return null;
    const text = v => Q.toString(v);
    return {
      problem,
      x: found.x.map(v => Q.toNumber(v)),
      certificate: { kind: 'qp-kkt', x: found.x.map(text), lam: found.y.map(text), active: found.active, H: problem.H.map(r => r.map(text)), psd: 'exact' }
    };
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

function gapProof(M, x) {
  if (M.classes.sheet === 'constant' || M.classes.sheet === 'affine') return null;
  const found = findGap(M, new Budget(EXACT_WORK));
  if (!found || !found.settled) return null;
  const goal = z => M.obj.sign * M.obj.f(M.run(z));
  const worse = goal(x) > found.upper + found.tolerance;
  return { problem: null, certificate: found.certificate, x: worse ? refine(M, found.x, found.inner) : x, adopted: worse, found };
}

function quadraticInfeasible(M) {
  const quad = exactQuadratic(M);
  if (!quad || quad.inexact) return null;
  const rows = { n: quad.n, rows: quad.rows, lo: quad.lo, hi: quad.hi, c: quad.c.map(() => Q.from(0)) };
  try {
    const certificate = certificateOf(rows, solveExact(rows, new Budget(EXACT_WORK)));
    return certificate && certificate.kind === 'lp-infeasible' ? { problem: rows, certificate } : null;
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

function rootsProof(M) {
  const found = findRoots(M, new Budget(EXACT_WORK));
  return found && found.certificate ? { problem: null, certificate: found.certificate } : null;
}

function exactProof(M, out, nodes) {
  if (M.ints.length && nodes > WHOLE_NODES) return null;
  const problem = exactProblem(M);
  if (!problem || problem.inexact || problem.n * problem.rows.length > 2500) return null;
  try {
    if (M.ints.length) return { problem, certificate: proveWhole(problem, M.ints, out.status === 'infeasible' ? null : out.x, new Budget(WHOLE_WORK)) };
    const budget = new Budget(EXACT_WORK);
    const result = solveExact(problem, budget);
    if (result.reason === 'bits') out.notes.push(note('N_EXACT_BITS', 'Numbers grew too large for the exact check, so this answer is verified, not proven exact.'));
    return { problem, result, certificate: certificateOf(problem, result) };
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

export function solve(M, options = {}) {
  const t0 = performance.now(), n = M.unk.length, R = { alts: [], notes: [], nodes: 0, runs: 0, work: 0, limit: M.budget ? M.budget.value : Infinity, stopped: null }, T = M.tol, sz = M.names.length + M.cons.length + 1;
  if (options.onProgress) meterWork(R, options.onProgress);
  if (T.set) R.notes.push(note('N_TOLERANCE_SET', 'Tolerance set: rules within ' + EXP(T.feas) + ', whole numbers and audit within ' + EXP(T.audit) + '.'));
  const audit = x => { const E = M.run(x); let v = 0; for (const c of M.cons) { const d = (c.l(E) - c.r(E)) * c.s; v = Math.max(v, c.op === '=' ? Math.abs(d) : c.op === '<' ? d : -d); } for (const i of M.ints) v = Math.max(v, Math.abs(x[i] - Math.round(x[i]))); return v; };
  const fin = (status, x) => {
    if (R.stopped) {
      R.cut = true;
      const none = status === 'infeasible' && !R.proof;
      R.notes.push(note(none ? 'N_BUDGET_NONE' : 'N_BUDGET', 'Stopped at the budget on line ' + (M.budget.line + 1) + ' in the ' + R.stopped + (none ? ' before any answer fit every rule. This does not show that none exists.' : '. The answer is the best found so far.')));
    }
    const quad = status === 'optimal' ? quadraticProof(M, x) : null;
    const gap = status === 'optimal' && !quad ? gapProof(M, x) : null;
    const answer = quad ? quad.x : gap ? gap.x : x;
    const out = makeResult(M, R, status, answer, M.run(answer), performance.now() - t0);
    const proof = quad || gap || (R.legacy === 'proven' ? exactProof(M, out, R.nodes) : null) || (status === 'solved' ? rootsProof(M) : null) || (status === 'infeasible' ? quadraticInfeasible(M) : null);
    const certificate = proof ? proof.certificate : null;
    const overrides = T.set > 0 && certificate !== null && certificate.kind === 'lp-infeasible' && out.status !== 'infeasible';
    if (out.status === 'optimal' && M.cons.some(c => c.strict && !c.tightened && Math.abs(c.l(out.E) - c.r(out.E)) * c.s < 1e-6)) {
      out.attained = false;
      out.notes.push(note('N_STRICT_APPROACHED', 'A strict rule is tight at this answer: approached, not reached.'));
    }
    if (overrides) out.notes.push(note('N_TOL_OVERRIDES_EXACT', 'Exactly infeasible; within tolerance ' + EXP(T.feas) + ' at these values'));
    certify(M, out, certificate, { completeSearch: R.legacy === 'proven', crossChecked: R.legacy === 'proven', budgetHit: R.cut === true, convex: false, sheetClass: M.classes.sheet, inexactInput: false, userTolOverride: overrides });
    if (gap && gap.adopted) out.notes = out.notes.filter(n => n.code !== 'N_STARTS_AGREE');
    if (gap && out.trust === 'enclosed') {
      const { lower, upper } = gap.found;
      out.gap = M.obj.sign > 0 ? { lower, upper, box: gap.certificate.box } : { lower: -upper, upper: -lower, box: gap.certificate.box };
    }
    if (proof) analyse(M, out, proof);
    return out;
  };
  if (!M.lines.some(l => l.trim())) return fin('empty', []);
  if (!n) { const E = M.run([]), bad = M.cons.some(c => !M.holds(c, E)); return fin(M.obj || (bad && M.ask) ? 'ask' : bad ? 'false' : 'calc', []); }
  if (!M.obj && !M.cons.length) return fin('free', M.g0);
  const nh = M.cons.filter(c => c.op === '=').length, cap = M.ints.length ? BUDGET.whole : BUDGET.start;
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
      R.work += 2 * n * sz;
      if (R.work >= R.next) R.beat();
      const c = C(x), J = jacobian(M, x), dh = [], dg = [], unit = (i, k) => { const e = new Array(n).fill(0); e[i] = k; return e; };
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
      let x, drift = false;
      if (M.obj) { const r = auglag(Cx, s0, nh, ng, tolA); if (!r) return null; x = polish(Cx, r.x); drift = r.drift; }
      else x = lm(feasRows, s0, 90, Cx.d ? feasJac : null);
      const c = x && C(x);
      return c && c.ok ? { x, f: c.f, v: viol(c), drift } : null;
    };
    const failed = [];
    for (const s0 of starts(k, lo, hi, seed)) {
      if (j++ && (R.work - w0 > cap || R.work > R.limit)) {
        if (R.work > R.limit) R.stopped ??= 'multi-start search';
        break;
      }
      R.runs++;
      const q = attempt(C, s0), v = q ? q.v : Infinity;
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
    if (M.obj) sols.sort((a, b) => a.f - b.f);
    const alts = [];
    if (!M.obj && nh >= n) for (const q of sols.slice(1)) if (alts.length < 5 && far(q.x, sols[0].x) && alts.every(a => far(a.x, q.x))) alts.push(q);
    return { ...sols[0], ok: true, alts, tried: R.runs - r0, agree: sols.filter(q => Math.abs(q.f - sols[0].f) <= 1e-6 * (1 + Math.abs(sols[0].f))).length };
  };
  const inf = v => Array(n).fill(v), L = linear(M);
  if (L) {
    const r = M.ints.length ? milp(L, M.ints, R, T) : simplex(L.A, L.ops, L.b, L.c, T.feas, R);
    if (r && r.status !== 'infeasible' && (r.status === 'unbounded' || audit(r.x) <= T.audit)) {
      R.method = 'exact simplex' + (M.ints.length ? ' + branch & bound' : ''); R.legacy = r.cut || (M.ints.length && r.status === 'unbounded') ? 'local' : 'proven'; R.cut = !!r.cut; R.runs = 1;
      if (M.ints.length && r.status === 'optimal') R.notes.push(r.cut ? note('N_WHOLE_CUT', 'Search stopped early after ' + R.nodes + ' sub-problems. A better whole-number answer may exist.') : note('N_WHOLE_PROVEN', 'Whole numbers proven by branch and bound across ' + R.nodes + ' sub-problems.'));
      if (r.status === 'optimal' && !M.obj && !M.ints.length && n <= 8) {
        R.limit = Infinity;
        R.ranges = M.unk.map((_, j) => [1, -1].map(d => { const c = Array(n).fill(0); c[j] = d; const q = simplex(L.A, L.ops, L.b, c, T.feas, R); return q && q.status === 'optimal' ? q.x[j] : -d * Infinity; }));
        R.unique = R.ranges.every(q => q[1] - q[0] <= 1e-7 * (1 + Math.abs(q[0])));
        R.notes.push(R.unique ? note('N_UNIQUE', 'Unique answer.') : note('N_MANY', 'Many answers fit. Each name shows its full range.'));
      }
      return fin(r.status === 'unbounded' ? 'unbounded' : M.obj ? 'optimal' : 'solved', r.x);
    }
    if (r && r.status === 'infeasible') { R.legacy = 'proven'; R.proof = r.frac ? 'Feasible with fractions. No whole-number answer exists.' : 'These linear rules contradict each other.'; }
    if (R.stopped) return fin('infeasible', M.g0);
    R.nodes = 0;
  }
  const root = relax(inf(-Infinity), inf(Infinity), M.obj ? (n <= 2 ? 8 : 5) : (n <= 3 ? 20 : 10), M.g0, 3);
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
    if (witness) res = { ...res, x: witness, drift: true };
  }
  R.alts = res.alts || [];
  R.method = (M.obj ? 'augmented Lagrangian + BFGS' : 'Levenberg–Marquardt') + (M.ints.length ? ' + branch & bound' : '');
  if (res.ok && M.obj && !M.ints.length) R.notes.push(note('N_STARTS_AGREE', res.agree + ' of ' + res.tried + ' starting points reached this value.'));
  if (R.proof) R.notes.push(note(R.proof.startsWith('Feasible') ? 'N_PROOF_FRACTIONS' : 'N_PROOF_CONTRADICT', R.proof));
  if (res.ok && !M.obj && nh < n && !M.ints.length && !R.proof) R.notes.push(note('N_UNDERDETERMINED', n + ' unknowns, ' + nh + ' equation' + (nh === 1 ? '' : 's') + ': many answers fit. Showing the one nearest the start.'));
  return fin(R.proof || !res.ok ? 'infeasible' : res.drift ? 'unbounded' : M.obj ? 'optimal' : 'solved', res.x);
}

