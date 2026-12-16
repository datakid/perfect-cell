import { Q } from '../num/rational.js';
import { Budget } from '../budget.js';
import { note } from '../notes.js';
import { exactProblem, solveExact, proveWhole, verifyFeasible } from './lp/exact.js';
import { numericPath } from './numeric-path.js';

const ZERO = Q.from(0);
const ONE = Q.from(1);
const WORK = 3e7;
const MARGINS = [1e-3, 1e-4, 1e-5];

const open = c => c.strict && !c.tightened;

const dot = (a, x) => a.reduce((s, v, j) => (Q.isZero(v) ? s : Q.add(s, Q.mul(v, x[j]))), ZERO);

const parse = text => {
  const [p, q = '1'] = text.split('/');
  return Q.ratio(BigInt(p), BigInt(q));
};

const rounded = (q, places) => {
  const scale = 10n ** BigInt(places);
  const twice = 2n * q.n * scale + (q.n >= 0n ? q.d : -q.d);
  return Q.ratio(twice / (2n * q.d), scale);
};

const room = (problem, rows, x) => verifyFeasible(problem, x) && rows.every(i => {
  const r = problem.rows[i];
  const used = dot(r.a, x);
  return Q.sign(r.op === '<=' ? Q.sub(r.b, used) : Q.sub(used, r.b)) > 0;
});

function lifted(problem, rows) {
  const n = problem.n;
  return {
    n: n + 1,
    rows: problem.rows.map((r, i) => ({ a: [...r.a, rows.includes(i) ? (r.op === '<=' ? ONE : Q.neg(ONE)) : ZERO], op: r.op, b: r.b })),
    lo: [...problem.lo, null],
    hi: [...problem.hi, ONE],
    c: [...Array(n).fill(ZERO), Q.neg(ONE)]
  };
}

export function strictRoom(M, point) {
  const rows = M.cons.flatMap((c, i) => (open(c) ? [i] : []));
  const base = exactProblem(M);
  if (!rows.length || !base || base.inexact) return null;
  const n = base.n;
  const problem = lifted(base, rows);
  const budget = new Budget(WORK);
  let best;
  try {
    if (M.ints.length) {
      const proof = point ? proveWhole(problem, M.ints, point, budget) : null;
      if (!proof || !proof.x) return null;
      best = proof.x.map(parse);
    } else {
      const found = solveExact(problem, budget);
      if (found.status !== 'optimal') return null;
      best = found.x;
    }
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
  if (Q.sign(best[n]) <= 0) return { empty: true };
  const exact = best.slice(0, n);
  for (let places = 0; places <= 9; places++) {
    const x = exact.map(v => rounded(v, places));
    if (room(base, rows, x)) return { empty: false, x: x.map(v => Q.toNumber(v)) };
  }
  return { empty: false, x: exact.map(v => Q.toNumber(v)) };
}

const shifted = (c, margin) => ({ ...c, r: c.op === '<' ? E => c.r(E) - margin / c.s : E => c.r(E) + margin / c.s });

export function nearInterior(M) {
  for (const margin of MARGINS) {
    const clone = Object.assign(Object.create(M), { cons: M.cons.map(c => (open(c) ? shifted(c, margin) : c)), obj: null });
    const R = { alts: [], notes: [], nodes: 0, runs: 0, work: 0, limit: Infinity, stopped: null };
    const found = numericPath(clone, R, (status, x) => ({ status, x }));
    const E = M.run(found.x);
    if (M.cons.every(c => M.holds(c, E, true))) return found.x;
  }
  return null;
}

const lineList = lines => (lines.length === 1 ? 'line ' + lines[0] : 'lines ' + lines.slice(0, -1).join(', ') + ' and ' + lines[lines.length - 1]);

const edge = (M, c, E) => {
  const d = (c.l(E) - c.r(E)) * c.s;
  return c.op === '=' || Math.abs(d) <= 1e-7 || (c.strict && !c.tightened && !M.holds(c, E, true));
};

export function settleStrict(M, status, x) {
  const E = M.run(x);
  const rules = M.cons.filter(open);
  if (!rules.length || rules.every(c => M.holds(c, E, true))) return null;
  const lines = list => [...new Set(list.map(c => c.line + 1))].sort((a, b) => a - b);
  const tight = lines(M.cons.filter(c => edge(M, c, E)));
  const broken = lines(rules.filter(c => !M.holds(c, E, true)));
  const exact = strictRoom(M, x);
  if (exact) {
    if (exact.empty) return { status: 'infeasible', x, notes: [note('N_STRICT_EMPTY', 'No value satisfies ' + lineList(tight) + ' together: the strict rule on ' + lineList(broken) + ' leaves only the boundary.')] };
    return { status, x: status === 'optimal' ? x : exact.x, notes: [] };
  }
  const found = nearInterior(M);
  if (M.obj) return found ? null : { status, x, notes: [note('N_STRICT_UNCONFIRMED', 'Could not confirm that the strict rule on ' + lineList(broken) + ' leaves any room. The goal value is a limit that may not be reached.')] };
  if (found) return { status, x: found, notes: [] };
  return { status: 'infeasible', x, notes: [note('N_STRICT_NONE', 'No value was found where the strict rule on ' + lineList(broken) + ' holds strictly. It may leave only the boundary.')] };
}
