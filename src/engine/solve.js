import { listRoots } from './solvers/root-list.js';
import { makeResult } from './result.js';
import { certify } from './audit/certify.js';
import { note } from './notes.js';
import { EXP } from './constants.js';
import { linear } from './solvers/lp/tableau.js';
import { simplex } from './solvers/lp/core.js';
import { milp, nodeKey } from './solvers/milp.js';
import { meterWork, Budget } from './budget.js';
import { exactProblem, exactQuadratic, solveExact, certificateOf, proveWhole, verifyOptimal, objectiveStep } from './solvers/lp/exact.js';
import { solveQP } from './solvers/qp.js';
import { numericPath } from './solvers/numeric-path.js';
import { settleStrict } from './solvers/strict.js';
import { verifyBasis, verifyRay, verifyFarkas, solveHinted } from './solvers/lp/basis.js';
import { simplex as floatSimplex } from './solvers/lp/tableau.js';
import { Q } from './num/rational.js';
import { solveSparse, LARGE_ROWS, LARGE_UNKNOWNS } from './solvers/lp/sparse.js';
import { sparseForm, boxOf, solveBoxed, BOXED_FROM, BOXED_SIZE } from './solvers/lp/boxed.js';
import { solveKernel } from './solvers/lp/kernel.js';
import { wholeRows } from './solvers/lp/cuts.js';
import { analyse } from './analysis/report.js';
import { settleRoots, searchBox } from './solvers/settle-roots.js';
import { boundsOf } from './solvers/box-sheet.js';

const EXACT_WORK = 3e7;
const ANSWER_NOTES = new Set(['N_UNIQUE', 'N_MANY', 'N_UNDERDETERMINED', 'N_STARTS_AGREE', 'N_UNSETTLED', 'N_WHOLE_PROVEN', 'N_WHOLE_FOUND', 'N_WHOLE_CUT']);

const WHOLE_WORK = 2.5e7;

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

function basisProof(problem, hint, status) {
  const budget = new Budget(EXACT_WORK);
  const step = () => { if (budget.charge(1) === false) throw new RangeError('exact work'); };
  if (status === 'unbounded') {
    const found = verifyRay(problem, hint, step);
    if (!found) return null;
    const result = { status: 'unbounded', x: found.x, ray: found.ray };
    return { problem, result, certificate: certificateOf(problem, result) };
  }
  if (status === 'infeasible') {
    const farkas = verifyFarkas(problem, hint, step);
    if (!farkas) return null;
    const result = { status: 'infeasible', farkas };
    return { problem, result, certificate: certificateOf(problem, result) };
  }
  const found = verifyBasis(problem, hint, step);
  if (!found) return null;
  const f = problem.c.reduce((sum, v, j) => (Q.isZero(v) ? sum : Q.add(sum, Q.mul(v, found.x[j]))), Q.from(0));
  const result = { status: 'optimal', x: found.x, y: found.y, f };
  return { problem, result, certificate: certificateOf(problem, result) };
}

const LIST_WORDS = [['Whole numbers found', 'Best value in the list found'], ['Feasible with fractions. No whole-number answer', 'Feasible between the listed values. No combination of listed values'], ['whole numbers and audit', 'listed values and audit'], [' 1 sub-problems.', ' 1 sub-problem.']];
const forList = text => LIST_WORDS.reduce((t, [from, to]) => t.replace(from, to), text);

function listWording(M, out, only) {
  if (only) out.notes = out.notes.map(n => ({ ...n, text: forList(n.text) }));
  if (!out.sensitivity) return;
  const rules = out.sensitivity.rules.filter(r => !M.cons[r.row].gen);
  const inputs = out.sensitivity.inputs.filter(i => !/\$\d+$/.test(i.name));
  out.sensitivity = rules.length ? { rules, inputs } : null;
}

function searchInside(M) {
  let bounds = null;
  try {
    bounds = boundsOf(M);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
  }
  return bounds ? searchBox(M, bounds.lo, bounds.hi) : null;
}

function leafHinter(problem, { form, seen }, budget) {
  const n = problem.n, m = problem.rows.length;
  const unit = j => Array.from({ length: n }, (_, k) => (k === j ? 1 : 0));
  const unitQ = j => Array.from({ length: n }, (_, k) => (k === j ? Q.from(1) : Q.from(0)));
  return node => {
    const number = v => (v === null ? null : Q.toNumber(v));
    const known = seen && seen.get(nodeKey(node.lo.map(number), node.hi.map(number)));
    let extra = [];
    let found = known;
    if (known) extra = known.ex.map(([u, op, v]) => ({ j: u.indexOf(1), op: op === '>' ? '>=' : '<=', v: Q.from(v) }));
    else {
      node.lo.forEach((v, j) => { if (v !== null) extra.push({ j, op: '>=', v }); });
      node.hi.forEach((v, j) => { if (v !== null) extra.push({ j, op: '<=', v }); });
      found = floatSimplex(form.A.concat(extra.map(e => unit(e.j))), form.ops.concat(extra.map(e => (e.op === '>=' ? '>' : '<'))), form.b.concat(extra.map(e => Q.toNumber(e.v))), form.c);
    }
    if (!found || found.status !== 'optimal' || !found.basis) return null;
    const lifted = { ...problem, rows: problem.rows.concat(extra.map(e => ({ a: unitQ(e.j), op: e.op, b: e.v }))), lo: problem.lo.map(() => null), hi: problem.hi.map(() => null) };
    const exact = verifyBasis(lifted, found.basis, () => { if (budget.charge(1) === false) throw new RangeError('exact work'); });
    if (!exact) return null;
    const y = exact.y.slice(0, m);
    if (!verifyOptimal(node, exact.x, y)) return null;
    return { status: 'optimal', x: exact.x, y, f: problem.c.reduce((sum, v, j) => (Q.isZero(v) ? sum : Q.add(sum, Q.mul(v, exact.x[j]))), Q.from(0)) };
  };
}

function floatStep(M, L) {
  const problem = exactProblem(M);
  if (!problem || problem.inexact) return 0;
  const step = objectiveStep(problem, M.ints);
  const at = problem.c.findIndex(v => !Q.isZero(v));
  if (!step || at < 0 || !L.c[at]) return 0;
  return Math.abs(Q.toNumber(step) * L.c[at] / Q.toNumber(problem.c[at]));
}

function boundText(M, L, r) {
  if (!M.obj || !Number.isFinite(r.bound)) return '';
  const at = L.c.findIndex(v => v !== 0);
  if (at < 0) return '';
  const unit = Math.abs(M.affine(M.obj.ast).coef.get(at) / L.c[at]);
  const room = Math.max(0, r.f - r.bound) * unit;
  return Number.isFinite(room) ? ' It can be better by at most ' + +room.toPrecision(4) + '.' : '';
}

function boxedAnswer(M, R) {
  const size = M.unk.length * M.cons.length;
  if (!M.obj || M.ints.length || M.classes.sheet !== 'affine' || size < BOXED_FROM || Number.isFinite(R.limit)) return null;
  const form = sparseForm(M);
  if (!form) return null;
  const box = boxOf(form);
  const first = size >= BOXED_SIZE ? solveKernel(form, box) : null;
  const r = first && first.status !== 'limit' ? first : solveBoxed(form, box);
  return r.status === 'optimal' && (size >= BOXED_SIZE || r.unique) ? r : null;
}

function exactProof(M, out, nodes, hint) {
  if (!M.ints.length && M.unk.length >= LARGE_UNKNOWNS && M.cons.length >= LARGE_ROWS) {
    out.notes.push(note('N_EXACT_LIMIT', 'This sheet is too large for the exact check, so this answer is verified, not proven exact.'));
    return null;
  }
  const problem = exactProblem(M);
  if (!problem || problem.inexact) return null;
  const big = problem.n * problem.rows.length > 2500;
  const limit = () => out.notes.push(note('N_EXACT_LIMIT', 'The exact check stopped at its work limit, so this answer is verified, not proven exact.'));
  const bits = () => out.notes.push(note('N_EXACT_BITS', 'Numbers grew too large for the exact check, so this answer is verified, not proven exact.'));
  try {
    if (!M.ints.length && big) {
      const proved = hint ? basisProof(problem, hint, out.status === 'solved' ? 'optimal' : out.status) : null;
      if (!proved) out.notes.push(note('N_EXACT_BASIS', 'The exact check could not confirm the basis of this sheet, so this answer is verified, not proven exact.'));
      return proved;
    }
    if (M.ints.length) {
      const budget = new Budget(WHOLE_WORK), why = {};
      const certificate = proveWhole(problem, M.ints, out.status === 'infeasible' ? null : out.x, budget, hint && hint.form ? leafHinter(problem, hint, budget) : null, why, objectiveStep(problem, M.ints));
      if (!certificate && (why.limit || budget.exhausted)) limit();
      return { problem, certificate };
    }
    const budget = new Budget(EXACT_WORK);
    const result = solveHinted(problem, budget, hint);
    if (result.reason === 'bits') bits();
    return { problem, result, certificate: certificateOf(problem, result) };
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    if (e.message === 'exact work') limit(); else bits();
    return null;
  }
}

export function solve(M, options = {}) {
  const t0 = performance.now(), n = M.unk.length, R = { alts: [], notes: [], nodes: 0, runs: 0, work: 0, limit: M.budget ? M.budget.value : Infinity, stopped: null }, T = M.tol, sz = M.names.length + M.cons.length + 1;
  if (options.onProgress) meterWork(R, options.onProgress);
  const listOnly = M.setInts.length > 0 && M.ints.every(i => M.setInts.includes(M.unk[i]));
  if (T.set) R.notes.push(note('N_TOLERANCE_SET', 'Tolerance set: rules within ' + EXP(T.feas) + ', whole numbers and audit within ' + EXP(T.audit) + '.'));
  const audit = x => { const E = M.run(x); let v = 0; for (const c of M.cons) { const d = (c.l(E) - c.r(E)) * c.s; v = Math.max(v, c.op === '=' ? Math.abs(d) : c.op === '<' ? d : -d); } for (const i of M.ints) v = Math.max(v, Math.abs(x[i] - Math.round(x[i]))); return v; };
  const fin = (status, x) => {
    if (R.stopped) {
      R.cut = true;
      const none = status === 'infeasible' && !R.proof;
      R.notes.push(note(none ? 'N_BUDGET_NONE' : 'N_BUDGET', 'Stopped at the budget on line ' + (M.budget.line + 1) + ' in the ' + R.stopped + (none ? ' before any answer fit every rule. This does not show that none exists.' : '. The answer is the best found so far.')));
    }
    const inside = status === 'infeasible' && !M.obj && !M.ints.length && !R.proof && !linear(M) ? searchInside(M) : null;
    if (inside) {
      status = 'solved';
      x = inside;
      R.notes = R.notes.filter(k => !ANSWER_NOTES.has(k.code));
      R.found = null;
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
    const raw = quad ? quad.x : found ? found.x : x;
    const root = status === 'solved' && !linear(M) && !(found && found.proof) ? settleRoots(M, raw) : null;
    const answer = root && root.settled && M.cons.every(c => M.holds(c, M.run(root.x))) ? root.x : raw;
    const loose = Boolean(root && (!root.settled || answer !== raw));
    const out = makeResult(M, R, status, answer, M.run(answer), performance.now() - t0);
    const proof = quad || (R.legacy === 'proven' && !(settled && settled.status === 'infeasible') ? exactProof(M, out, R.nodes, R.hint) : null) || (found ? found.proof : null);
    const certificate = proof ? proof.certificate : null;
    if (certificate && certificate.kind === 'lp-unbounded' && settled && settled.status === 'unbounded') certificate.x = Array.from(x, v => Q.toString(Q.fromDouble(v)));
    const overrides = T.set > 0 && certificate !== null && certificate.kind === 'lp-infeasible' && out.status !== 'infeasible';
    if (out.status === 'optimal' && M.cons.some(c => c.strict && !c.tightened && Math.abs(c.l(out.E) - c.r(out.E)) * c.s < 1e-6)) {
      out.attained = false;
      out.notes.push(note('N_STRICT_APPROACHED', 'A strict rule is tight at this answer: approached, not reached.'));
    }
    if (out.status === 'optimal' && R.level !== undefined) {
      out.f = R.level;
      out.attained = false;
      out.notes.push(note('N_LEVELS_OFF', 'The goal levels off toward this value without reaching it. Checked by sampling far points, not proven.'));
    }
    if (overrides) out.notes.push(note('N_TOL_OVERRIDES_EXACT', 'Exactly infeasible; within tolerance ' + EXP(T.feas) + ' at these values'));
    certify(M, out, certificate, { completeSearch: R.legacy === 'proven', crossChecked: R.legacy === 'proven', budgetHit: R.cut === true, convex: Boolean(quad || (found && found.convex)), sheetClass: M.classes.sheet, inexactInput: false, userTolOverride: overrides, looseRoot: loose });
    if (found) found.after(out);
    if (loose && out.status === 'solved') {
      out.notes.push(note('N_ROOT_LOOSE', root.settled ? 'The first values found were off at this scale. These are refined, not proven.' : 'These values fit within the tolerance, but the exact answer could be far from them at this scale.'));
    }
    if (out.status === 'solved') listRoots(M, out);
    if (proof) analyse(M, out, proof);
    if (M.setInts.length) listWording(M, out, listOnly);
    return out;
  };
  if (!M.lines.some(l => l.trim())) return fin('empty', []);
  if (!n) { const E = M.run([]), bad = M.cons.some(c => !M.holds(c, E, true)); return fin(M.obj || (bad && M.ask) ? 'ask' : bad ? 'false' : 'calc', []); }
  if (!M.obj && !M.cons.length) return fin('free', M.g0);
  const quick = boxedAnswer(M, R);
  if (quick && audit(quick.x) <= T.audit) {
    R.hint = quick.basis;
    R.method = 'bounded dual simplex';
    R.legacy = 'proven';
    R.runs = 1;
    return fin('optimal', quick.x);
  }
  const L = linear(M);
  if (L) {
    const large = !M.ints.length && L.c.length >= LARGE_UNKNOWNS && L.A.length >= LARGE_ROWS ? solveSparse(L.A, L.ops, L.b, L.c, T.feas) : null;
    const r = large || (M.ints.length ? milp(L, M.ints, R, T, floatStep(M, L), true, () => wholeRows(exactProblem(M), M.ints)) : simplex(L.A, L.ops, L.b, L.c, T.feas, R));
    if (r && r.status !== 'infeasible' && (r.status === 'unbounded' || audit(r.x) <= T.audit)) {
      R.hint = M.ints.length ? { form: L, seen: R.seen } : r.basis ?? null;
      R.method = large ? 'sparse revised simplex' : 'exact simplex' + (M.ints.length ? ' + branch & bound' : ''); R.legacy = r.cut || (M.ints.length && r.status === 'unbounded') ? 'local' : 'proven'; R.cut = !!r.cut; R.runs = 1;
      if (M.ints.length && r.status === 'optimal') R.notes.push(r.cut ? note('N_WHOLE_CUT', 'Search stopped early after ' + R.nodes + (R.nodes === 1 ? ' sub-problem' : ' sub-problems') + '. A better whole-number answer may exist.' + boundText(M, L, r)) : note('N_WHOLE_PROVEN', 'Whole numbers proven by branch and bound across ' + R.nodes + (R.nodes === 1 ? ' sub-problem.' : ' sub-problems.')));
      if (r.status === 'optimal' && !M.obj && !M.ints.length && n <= 8) {
        R.limit = Infinity;
        R.ranges = M.unk.map((_, j) => [1, -1].map(d => { const c = Array(n).fill(0); c[j] = d; const q = simplex(L.A, L.ops, L.b, c, T.feas, R); return q && q.status === 'optimal' ? q.x[j] : -d * Infinity; }));
        R.unique = R.ranges.every(q => q[1] - q[0] <= 1e-7 * (1 + Math.abs(q[0])));
        R.notes.push(R.unique ? note('N_UNIQUE', 'Unique answer.') : note('N_MANY', 'Many answers fit. Each name shows its full range.'));
      }
      return fin(r.status === 'unbounded' ? 'unbounded' : M.obj ? 'optimal' : 'solved', r.x);
    }
    if (r && r.status === 'infeasible') { R.hint = M.ints.length ? { form: L, seen: R.seen } : r.basis ?? null; R.legacy = 'proven'; R.proof = r.frac ? 'Feasible with fractions. No whole-number answer exists.' : 'These linear rules contradict each other.'; }
    if (R.stopped) return fin('infeasible', M.g0);
    R.nodes = 0;
  }
  return numericPath(M, R, fin);
}

