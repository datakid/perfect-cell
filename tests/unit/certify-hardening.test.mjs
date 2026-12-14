import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { certify } from '../../src/engine/audit/certify.js';
import { exactProblem, exactQuadratic, solveExact, certificateOf, proveWhole } from '../../src/engine/solvers/lp/exact.js';
import { Q } from '../../src/engine/num/rational.js';
import { Budget } from '../../src/engine/budget.js';

const CTX = { completeSearch: true, crossChecked: true, convex: false, budgetHit: false, inexactInput: false, userTolOverride: false, sheetClass: 'affine' };
const verdict = (M, R, cert, ctx = CTX) => certify(M, { ...R, x: Array.from(R.x) }, cert, ctx);
const refusedOrLower = (M, R, cert, ctx) => verdict(M, R, cert, ctx) !== 'exact';
const withH = (M, cert) => ({ ...cert, H: exactQuadratic(M).H.map(r => r.map(v => Q.toString(v))) });

const wholeCase = sheet => {
  const M = build(sheet), R = solve(M);
  const cert = proveWhole(exactProblem(M), M.ints, R.status === 'infeasible' ? null : R.x, new Budget(2e6));
  return { M, R, cert, clone: () => JSON.parse(JSON.stringify(cert)) };
};

const GAP = 'x is whole\nx >= 0.2\nx <= 0.8';
const WHOLE = 'x is whole\ny is whole\n3*x + 5*y <= 16\n2*x + y <= 7\nx >= 0\ny >= 0\nmaximize 2*x + 3*y';
const HALF = 'x is whole\ny is whole\nx >= 0\ny >= 0\n2*x + 2*y <= 5\nmaximize x + y';

test('whole-number proofs: the untouched certificates are exact', () => {
  for (const sheet of [GAP, WHOLE, HALF]) {
    const c = wholeCase(sheet);
    eq(verdict(c.M, c.R, c.cert), 'exact', sheet);
  }
});

test('whole-number proofs: leaves that are missing or not a list are refused, never thrown on', () => {
  const c = wholeCase(GAP);
  for (const leaves of [null, undefined, 'x', 7, {}, []]) {
    const cert = { ...c.clone(), leaves };
    eq(refusedOrLower(c.M, c.R, cert), true, JSON.stringify(leaves));
  }
});

test('whole-number proofs: a gap between the leaves is refused, an overlap is fine', () => {
  const c = wholeCase(GAP);
  const gapLow = c.clone(); gapLow.leaves[0].lo = ['2'];
  eq(refusedOrLower(c.M, c.R, gapLow), true, 'upper leaf starts at 2');
  const gapHigh = c.clone(); gapHigh.leaves[1].hi = ['-1'];
  eq(refusedOrLower(c.M, c.R, gapHigh), true, 'lower leaf ends at -1');
  const twice = c.clone(); twice.leaves.push(JSON.parse(JSON.stringify(twice.leaves[0])));
  eq(verdict(c.M, c.R, twice), 'exact', 'a repeated leaf');
  const swapped = c.clone(); swapped.leaves.reverse();
  eq(verdict(c.M, c.R, swapped), 'exact', 'leaves in the other order');
});

test('whole-number proofs: leaf bounds must be lists of whole numbers of the right length', () => {
  const c = wholeCase(GAP);
  const bad = [
    leaf => { leaf.lo = null; },
    leaf => { leaf.lo = '1'; },
    leaf => { leaf.lo = ['1', '1']; },
    leaf => { leaf.lo = []; },
    leaf => { leaf.hi = null; },
    leaf => { leaf.hi = ['1', '1']; },
    leaf => { leaf.lo = ['1/2']; leaf.hi = [null]; },
    leaf => { leaf.lo = ['abc']; }
  ];
  for (const tamper of bad) for (const k of [0, 1]) {
    const cert = c.clone();
    tamper(cert.leaves[k]);
    eq(refusedOrLower(c.M, c.R, cert), true, JSON.stringify(cert.leaves[k]));
  }
});

test('whole-number proofs: a contradiction must be a list of rows with a list of weights of the same length, and must be strict', () => {
  const c = wholeCase(GAP);
  const bad = [
    p => { p.u = null; },
    p => { p.rows = 'x'; },
    p => { p.u = ['1']; },
    p => { p.u = ['0', '0']; },
    p => { p.rows = [{ row: 99 }, { row: 99 }]; },
    p => { p.rows = [{ var: 0, side: 'hi' }, { var: 0, side: 'hi' }]; }
  ];
  for (const tamper of bad) for (const k of [0, 1]) {
    const cert = c.clone();
    tamper(cert.leaves[k].cert);
    eq(refusedOrLower(c.M, c.R, cert), true, JSON.stringify(cert.leaves[k].cert));
  }
});

test('whole-number proofs: the point must be whole and must keep every rule, each on its own', () => {
  const fraction = wholeCase(HALF);
  const half = fraction.clone(); half.x = ['5/4', '5/4'];
  eq(refusedOrLower(fraction.M, { ...fraction.R, x: [1.25, 1.25] }, half), true, 'a fractional point that beats the whole optimum');
  const over = fraction.clone(); over.x = ['3', '0'];
  eq(refusedOrLower(fraction.M, { ...fraction.R, x: [3, 0] }, over), true, 'a whole point that breaks a rule and beats the whole optimum');
  eq(verdict(fraction.M, fraction.R, fraction.clone()), 'exact');
});

test('quadratic proofs: a zero multiplier on an inactive rule is allowed, a wrong sign is not', () => {
  const s = 'minimize (x - 3) ^ 2 + (y - 1) ^ 2\nx >= 1\nx <= 10';
  const M = build(s), R = { status: 'optimal', x: [3, 1], resid: 0 };
  const cert = withH(M, { kind: 'qp-kkt', x: ['3', '1'], lam: ['0', '0'], active: [], psd: 'exact' });
  const ctx = { ...CTX, sheetClass: 'quadratic' };
  eq(verdict(M, R, cert, ctx), 'exact');
  const wrong = { ...cert, lam: ['-1', '0'] };
  eq(refusedOrLower(M, R, wrong, ctx), true, 'a negative multiplier on a lower bound');
  const pushed = { ...cert, lam: ['0', '1'] };
  eq(refusedOrLower(M, R, pushed, ctx), true, 'a positive multiplier on an upper bound');
  const slack = { ...cert, lam: ['1', '0'] };
  eq(refusedOrLower(M, R, slack, ctx), true, 'a multiplier on a rule that is not tight');
});

test('quadratic proofs: stationarity must hold at every variable', () => {
  const s = 'minimize (x - 3) ^ 2 + (y - 1) ^ 2\nx >= 1';
  const M = build(s), ctx = { ...CTX, sheetClass: 'quadratic' };
  const ok1 = { status: 'optimal', x: [3, 1], resid: 0 };
  eq(verdict(M, ok1, withH(M, { kind: 'qp-kkt', x: ['3', '1'], lam: ['0'], active: [], psd: 'exact' }), ctx), 'exact');
  const off = { status: 'optimal', x: [3.5, 1], resid: 0 };
  eq(refusedOrLower(M, off, withH(M, { kind: 'qp-kkt', x: ['7/2', '1'], lam: ['0'], active: [], psd: 'exact' }), ctx), true, 'x moved');
  const offY = { status: 'optimal', x: [3, 2], resid: 0 };
  eq(refusedOrLower(M, offY, withH(M, { kind: 'qp-kkt', x: ['3', '2'], lam: ['0'], active: [], psd: 'exact' }), ctx), true, 'y moved');
});

test('quadratic proofs: only a positive semidefinite Hessian is accepted, with or without cross terms and zero pivots', () => {
  const ctx = { ...CTX, sheetClass: 'quadratic' };
  const at0 = { status: 'optimal', x: [0, 0], resid: 0 };
  const cert = { kind: 'qp-kkt', x: ['0', '0'], lam: ['0', '0', '0', '0'], active: [], psd: 'exact' };
  const box = '\nx between -1 and 1\ny between -1 and 1';
  const cases = [
    ['minimize x * y' + box, false, 'zero pivot with a cross term'],
    ['minimize 0.5 * x ^ 2 + 2 * x * y + 0.5 * y ^ 2' + box, false, 'indefinite through a cross term'],
    ['minimize x ^ 2 - y ^ 2' + box, false, 'negative pivot'],
    ['minimize x ^ 2 + x * y + y ^ 2' + box, true, 'positive definite with a cross term'],
    ['minimize x ^ 2 + y ^ 2' + box, true, 'positive definite'],
    ['minimize x ^ 2' + box, true, 'semidefinite with a zero pivot']
  ];
  for (const [sheet, want, why] of cases) {
    const M = build(sheet);
    eq(verdict(M, at0, withH(M, cert), ctx) === 'exact', want, why);
  }
});

test('the displayed point may differ from the proved point by 1e-9 of its size, no more', () => {
  const M = build('x >= 0');
  const at = text => verdict(M, { status: 'solved', x: [1], resid: 0 }, { kind: 'lp-feasible', x: [text] });
  eq(at('1000000002/1000000000'), 'exact');
  eq(at('999999998/1000000000'), 'exact');
  eq(at('10000000021/10000000000') === 'exact', false);
  eq(at('9999999979/10000000000') === 'exact', false);
});

test('a literal with an exponent is read exactly up to 400 and not beyond', () => {
  const sheet = e => 'x >= 1\nx <= 2\nx >= -1e-' + e + '\nminimize x';
  eq(solve(build(sheet(400))).trust, 'exact');
  eq(solve(build(sheet(401))).trust === 'exact', false);
});

const PLANE = 'x is whole\ny is whole\nx >= 1\nx <= 0';
const PROOF = { kind: 'lp-infeasible', u: ['-1', '1'], rows: [{ row: 0 }, { row: 1 }] };
const leaf = (lo, hi) => ({ lo: lo.map(v => (v === null ? null : String(v))), hi: hi.map(v => (v === null ? null : String(v))), cert: PROOF });
const covered = leaves => {
  const M = build(PLANE), R = solve(M);
  eq(R.status, 'infeasible');
  return verdict(M, R, { kind: 'milp', x: null, leaves }) === 'exact';
};
const N = null;

test('whole-number cover: boxes that leave out no whole point are accepted', () => {
  const good = [
    [leaf([N, N], [0, N]), leaf([1, N], [N, N])],
    [leaf([N, N], [N, 0]), leaf([N, 1], [N, N])],
    [leaf([N, N], [-3, N]), leaf([-2, N], [N, N])],
    [leaf([N, N], [-1, N]), leaf([0, N], [0, N]), leaf([1, N], [N, N])],
    [leaf([N, N], [0, 0]), leaf([N, 1], [0, N]), leaf([1, N], [N, 0]), leaf([1, 1], [N, N])],
    [leaf([N, N], [5, N]), leaf([3, N], [N, N])],
    [leaf([N, N], [N, N])],
    [leaf([N, N], [-7, N]), leaf([-6, N], [2, N]), leaf([3, N], [N, N])],
    [leaf([N, N], [N, -4]), leaf([N, -3], [N, 4]), leaf([N, 5], [N, N])]
  ];
  good.forEach((leaves, k) => eq(covered(leaves), true, 'cover ' + k));
});

test('whole-number cover: any whole point left out refuses the proof', () => {
  const bad = [
    [leaf([N, N], [0, N]), leaf([2, N], [N, N])],
    [leaf([N, N], [-3, N]), leaf([-1, N], [N, N])],
    [leaf([N, N], [-1, N]), leaf([0, N], [0, N]), leaf([2, N], [N, N])],
    [leaf([N, N], [0, 0]), leaf([N, 1], [0, N]), leaf([1, N], [N, 0])],
    [leaf([-5, -5], [5, 5])],
    [leaf([N, N], [0, N])],
    [leaf([1, N], [N, N])],
    [leaf([N, N], [N, 0]), leaf([N, 2], [N, N])],
    [leaf([N, N], [-7, N]), leaf([-5, N], [2, N]), leaf([3, N], [N, N])],
    [leaf([N, N], [-7, N]), leaf([-6, N], [2, N]), leaf([4, N], [N, N])],
    [leaf([N, N], [N, -4]), leaf([N, -3], [N, 4]), leaf([N, 6], [N, N])],
    [leaf([N, N], [0, N]), leaf([1, N], [N, 0])]
  ];
  bad.forEach((leaves, k) => eq(covered(leaves), false, 'gap ' + k));
});

test('a product that makes the goal cubic is never read as a quadratic one', () => {
  const s = 'minimize x * x * y\nx between 1 and 2\ny between 1 and 2';
  const M = build(s), R = solve(M);
  eq(R.trust === 'exact', false);
  const cert = { kind: 'qp-kkt', x: ['3/2', '3/2'], lam: ['0', '0', '0', '0'], active: [], psd: 'exact' };
  eq(verdict(M, { status: 'optimal', x: [1.5, 1.5], resid: 0 }, cert, { ...CTX, sheetClass: 'quadratic' }) === 'exact', false);
});
