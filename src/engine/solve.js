import { makeResult } from './result.js';
import { certify } from './audit/certify.js';
import { note } from './notes.js';
import { EXP } from './constants.js';
import { linear, simplex } from './solvers/lp/tableau.js';
import { milp } from './solvers/milp.js';
import { meterWork, Budget } from './budget.js';
import { exactProblem, exactQuadratic, solveExact, certificateOf, proveWhole } from './solvers/lp/exact.js';
import { solveQP } from './solvers/qp.js';
import { numericPath } from './solvers/numeric-path.js';
import { settleStrict } from './solvers/strict.js';
import { Q } from './num/rational.js';
import { analyse } from './analysis/report.js';

const EXACT_WORK = 3e7;
const ANSWER_NOTES = new Set(['N_UNIQUE', 'N_MANY', 'N_UNDERDETERMINED', 'N_STARTS_AGREE', 'N_WHOLE_PROVEN', 'N_WHOLE_FOUND', 'N_WHOLE_CUT']);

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
    const settled = status === 'solved' || status === 'optimal' || status === 'unbounded' ? settleStrict(M, status, x) : null;
    if (settled) {
      status = settled.status;
      x = settled.x;
      if (status === 'infeasible') {
        R.notes = R.notes.filter(k => !ANSWER_NOTES.has(k.code));
        R.ranges = null;
        R.unique = undefined;
      }
      R.notes.push(...settled.notes);
    }
    const quad = status === 'optimal' ? quadraticProof(M, x) : null;
    const found = !quad && !settled && R.found ? R.found() : null;
    const answer = quad ? quad.x : found ? found.x : x;
    const out = makeResult(M, R, status, answer, M.run(answer), performance.now() - t0);
    const proof = quad || (R.legacy === 'proven' ? exactProof(M, out, R.nodes) : null) || (found ? found.proof : null);
    const certificate = proof ? proof.certificate : null;
    if (certificate && certificate.kind === 'lp-unbounded' && settled && settled.status === 'unbounded') certificate.x = Array.from(x, v => Q.toString(Q.fromDouble(v)));
    const overrides = T.set > 0 && certificate !== null && certificate.kind === 'lp-infeasible' && out.status !== 'infeasible';
    if (out.status === 'optimal' && M.cons.some(c => c.strict && !c.tightened && Math.abs(c.l(out.E) - c.r(out.E)) * c.s < 1e-6)) {
      out.attained = false;
      out.notes.push(note('N_STRICT_APPROACHED', 'A strict rule is tight at this answer: approached, not reached.'));
    }
    if (overrides) out.notes.push(note('N_TOL_OVERRIDES_EXACT', 'Exactly infeasible; within tolerance ' + EXP(T.feas) + ' at these values'));
    certify(M, out, certificate, { completeSearch: R.legacy === 'proven', crossChecked: R.legacy === 'proven', budgetHit: R.cut === true, convex: Boolean(found && found.convex), sheetClass: M.classes.sheet, inexactInput: false, userTolOverride: overrides });
    if (found) found.after(out);
    if (proof) analyse(M, out, proof);
    return out;
  };
  if (!M.lines.some(l => l.trim())) return fin('empty', []);
  if (!n) { const E = M.run([]), bad = M.cons.some(c => !M.holds(c, E, true)); return fin(M.obj || (bad && M.ask) ? 'ask' : bad ? 'false' : 'calc', []); }
  if (!M.obj && !M.cons.length) return fin('free', M.g0);
  const L = linear(M);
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
  return numericPath(M, R, fin);
}

