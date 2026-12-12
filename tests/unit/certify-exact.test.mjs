import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { certify } from '../../src/engine/audit/certify.js';
import { exactProblem, solveExact, certificateOf } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { analyseSheet, checkCertificate } from '../oracle/check-cert.mjs';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sheetText(r) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const n = int(1, 4);
  const names = ['x', 'y', 'z', 'w'].slice(0, n);
  const num = () => (r() < 0.7 ? String(int(1, 9)) : (int(1, 99) / 10).toFixed(1));
  const side = () => {
    const parts = names.filter(() => r() < 0.7).map(nm => (r() < 0.25 ? '-' : '') + num() + '*' + nm);
    return parts.length ? parts.join(' + ').replace('+ -', '- ') : num() + '*' + names[0];
  };
  const lines = [];
  if (r() < 0.9) lines.push((r() < 0.5 ? 'maximize ' : 'minimize ') + side());
  for (let k = int(0, 6); k > 0; k--) lines.push(side() + ' ' + ['<=', '>=', '='][r() < 0.15 ? 2 : r() < 0.5 ? 0 : 1] + ' ' + (r() < 0.2 ? '-' : '') + num());
  if (r() < 0.25) lines.push(names[int(0, n - 1)] + ' between ' + int(0, 3) + ' and ' + int(2, 9));
  return lines.join('\n');
}

const CTX = { sheetClass: 'affine', completeSearch: true, crossChecked: true };

function exactCase(text) {
  const M = build(text);
  if (M.err >= 0 || M.ints.length || !M.unk.length) return null;
  const problem = exactProblem(M);
  if (!problem) return null;
  const result = solveExact(problem, new Budget(1e12));
  if (result.status === 'limit') return null;
  const certificate = certificateOf(problem, result);
  if (!certificate) return null;
  const status = result.status === 'optimal' && !M.obj ? 'solved' : result.status;
  const x = result.x ? result.x.map(Q.toNumber) : M.unk.map(() => 0);
  return { M, certificate, R: { status, x, resid: 0 } };
}

const trustOf = (c, certificate = c.certificate, R = c.R, ctx = CTX) => certify(c.M, { ...R, x: R.x.slice() }, certificate, ctx);
const FLAT = ['x + y <= 10\nx >= 2\nmaximize 3*x + 2*y', 'x + y <= 10\nx >= 2\ny >= 0\nmaximize 3*x + 2*y', 'x + y <= 1\nx + y >= 3', 'a + b = 10\na - b = 2', 'x >= 1\nmaximize x'];
const bump = list => list.map((v, k) => (k === 0 ? Q.toString(Q.add(Q.from(v), Q.from(1))) : v));
const negate = list => list.map(v => Q.toString(Q.neg(Q.from(v))));

test('certify: every exact result of 600 random sheets reaches exact trust, and the independent oracle agrees on each certificate', () => {
  const r = rng(7101);
  const seen = { optimal: 0, solved: 0, infeasible: 0, unbounded: 0 };
  for (let i = 0; i < 600; i++) {
    const text = sheetText(r);
    const c = exactCase(text);
    if (!c) continue;
    seen[c.R.status]++;
    eq(trustOf(c), 'exact', c.certificate.kind + ' on ' + JSON.stringify(text));
    ok(checkCertificate(text, c.certificate).ok, 'oracle refused ' + JSON.stringify(text));
  }
  ok(seen.optimal > 80 && seen.infeasible > 30 && seen.unbounded > 30, JSON.stringify(seen));
});

test('certify: on tampered certificates the checker and the oracle give the same verdict every time', () => {
  const r = rng(7102);
  const counts = { 'lp-optimal': [0, 0], 'lp-unbounded': [0, 0], 'lp-infeasible': [0, 0] };
  for (let i = 0; i < 900; i++) {
    const text = sheetText(r);
    const c = exactCase(text);
    if (!c) continue;
    const cert = c.certificate;
    const variants = cert.kind === 'lp-optimal' ? [{ ...cert, y: bump(cert.y) }, { ...cert, y: negate(cert.y) }] : cert.kind === 'lp-unbounded' ? [{ ...cert, ray: negate(cert.ray) }, { ...cert, ray: bump(cert.ray) }] : [{ ...cert, u: bump(cert.u) }, { ...cert, u: negate(cert.u) }];
    for (const bad of variants) {
      if ((bad.y ?? bad.ray ?? bad.u).length === 0) continue;
      const mine = trustOf(c, bad) === 'exact';
      const theirs = checkCertificate(text, bad).ok;
      eq(mine, theirs, cert.kind + ' on ' + JSON.stringify(text) + ' with ' + JSON.stringify(bad));
      counts[cert.kind][0]++;
      if (!mine) counts[cert.kind][1]++;
    }
  }
  for (const [kind, [total, refused]] of Object.entries(counts)) ok(total > 50 && refused > total / 3, kind + ' ' + refused + ' of ' + total);
});

test('certify: a negated Farkas vector is a proof too, a vector with the wrong signs is not', () => {
  const c = exactCase('x + y <= 1\nx + y >= 3');
  eq(trustOf(c), 'exact');
  eq(trustOf(c, { ...c.certificate, u: negate(c.certificate.u) }), 'exact');
  eq(trustOf(c, { ...c.certificate, u: c.certificate.u.map(() => '1') }), 'verified');
  eq(trustOf(c, { ...c.certificate, u: c.certificate.u.map(() => '0') }), 'verified');
});

test('certify: the certificate must prove the status it is given with', () => {
  const optimal = exactCase('x + y <= 10\nx >= 2\ny >= 0\nmaximize 3*x + 2*y');
  eq(optimal.R.status, 'optimal');
  eq(trustOf(optimal), 'exact');
  for (const status of ['infeasible', 'unbounded']) eq(trustOf(optimal, optimal.certificate, { ...optimal.R, status }) === 'exact', false, status);
  const infeasible = exactCase('x + y <= 1\nx + y >= 3');
  eq(trustOf(infeasible, infeasible.certificate, { ...infeasible.R, status: 'optimal' }) === 'exact', false);
  const free = exactCase('a + b = 10\na - b = 2');
  eq(free.R.status, 'solved');
  eq(trustOf(free), 'exact');
  eq(trustOf(free, { kind: 'lp-feasible', x: free.certificate.x }), 'exact');
});

test('certify: the displayed point must be the proved point', () => {
  const c = exactCase('a + b = 10\na - b = 2');
  eq(trustOf(c), 'exact');
  eq(trustOf(c, c.certificate, { ...c.R, x: [c.R.x[0] + 1e-3, c.R.x[1]] }), 'verified');
  eq(trustOf(c, c.certificate, { ...c.R, x: [c.R.x[0] * (1 + 1e-12), c.R.x[1]] }), 'exact');
  eq(trustOf(c, c.certificate, { ...c.R, x: [c.R.x[0]] }), 'verified');
  eq(trustOf(c, c.certificate, { ...c.R, x: [NaN, c.R.x[1]] }), 'verified');
});

test('certify: malformed certificates are refused, never thrown on', () => {
  const c = exactCase('x + y <= 10\nx >= 2\ny >= 0\nmaximize 3*x + 2*y');
  const good = c.certificate;
  const refused = bad => eq(trustOf(c, bad) === 'exact', false, JSON.stringify(bad));
  refused(null);
  refused({});
  refused({ kind: 'lp-optimal' });
  refused({ ...good, x: good.x.slice(1) });
  refused({ ...good, y: good.y.concat('0') });
  refused({ ...good, x: ['1/0', '0'] });
  refused({ ...good, x: ['1.5', '0'] });
  refused({ ...good, x: [1, 2] });
  refused({ ...good, y: 'nope' });
  for (const kind of ['milp', 'qp-kkt', 'enclosure', 'gap', 'lp-unknown']) refused({ ...good, kind });
  const f = exactCase('x + y <= 1\nx + y >= 3').certificate;
  const farkas = exactCase('x + y <= 1\nx + y >= 3');
  const bad = cert => eq(trustOf(farkas, cert) === 'exact', false, JSON.stringify(cert));
  bad({ ...f, rows: f.rows.map(() => ({ var: 0, side: 'lo' })) });
  bad({ ...f, rows: f.rows.map(() => ({ row: 0 })) });
  bad({ ...f, rows: f.rows.map(() => ({ row: 99 })) });
  bad({ ...f, rows: [] });
  bad({ ...f, u: f.u.slice(1) });
});

test('certify: sheets the checker cannot read exactly are never exact', () => {
  const cases = ['x * y <= 4\nmaximize x', 'x + y <= pi\nmaximize x + y', 'x^2 <= 4\nmaximize x', 'x / y <= 4\nmaximize x', 'x + y <= 4\nx is whole\nmaximize x + y', 'sqrt(x) <= 2\nmaximize x'];
  for (const text of cases) {
    const M = build(text);
    const certificate = { kind: 'lp-optimal', x: M.unk.map(() => '0'), y: M.cons.map(() => '0') };
    eq(certify(M, { status: 'optimal', x: M.unk.map(() => 0), resid: 0 }, certificate, { ...CTX, sheetClass: 'nonlinear' }) === 'exact', false, text);
  }
});

test('certify: names, percentages, powers of constants, divisions by constants and decimals are read exactly', () => {
  const sheets = [
    'cost = 4.50\nprice = 12\nmargin = price - cost\nx + y <= 10 * margin\nx >= 1\nmaximize x + 2 * y\ny <= 7.5%*100',
    'rate = 6.5% / 12\nx * 3 >= 2^3 * rate\nx <= 1e-3 * 5000\nminimize x',
    '-x + 0.25 * y = -(2 + 1/4)\ny between 1 and 9\nminimize x + y'
  ];
  for (const text of sheets) {
    const c = exactCase(text);
    ok(c !== null, text);
    eq(trustOf(c), 'exact', text);
    if (analyseSheet(text).ok) ok(checkCertificate(text, c.certificate).ok, text);
  }
});

test('certify: the caps still apply to an accepted certificate', () => {
  const c = exactCase('x + y <= 10\nx >= 2\ny >= 0\nmaximize 3*x + 2*y');
  eq(trustOf(c, c.certificate, c.R, { ...CTX, inexactInput: true }), 'verified');
  eq(trustOf(c, c.certificate, c.R, { ...CTX, userTolOverride: true }), 'verified');
  eq(trustOf(c, c.certificate, c.R, { ...CTX, budgetHit: true }), 'unproven');
  eq(trustOf(c, c.certificate, { ...c.R, resid: 1 }), 'unproven');
});

test('certify: without a certificate the old rules decide, and blank statuses stay blank', () => {
  const c = exactCase('a + b = 10\na - b = 2');
  eq(trustOf(c, null), 'verified');
  eq(trustOf(c, null, { ...c.R, resid: 1 }), 'unproven');
  for (const status of ['empty', 'calc', 'false', 'ask', 'free']) eq(trustOf(c, c.certificate, { ...c.R, status }), null);
});

test('certify: handwritten sheets reach exact trust', () => {
  for (const text of FLAT) {
    const c = exactCase(text);
    ok(c !== null, text);
    eq(trustOf(c), 'exact', text);
  }
});

const judge = (text, status, x, certificate, ctx = CTX) => certify(build(text), { status, x, resid: 0 }, certificate, ctx);
const BOX = 'x + y <= 10\nx >= 2\ny >= 0\nmaximize 3*x + 2*y';
const optimum = (x, y) => ({ kind: 'lp-optimal', x: x.map(String), y: y.map(String) });

test('certify: an optimality proof needs a feasible point, dual signs, a vanishing dual combination and equal values, each on its own', () => {
  eq(judge(BOX, 'optimal', [10, 0], optimum([10, 0], [-3, 0, 1])), 'exact');
  eq(judge(BOX, 'optimal', [5, 0], optimum([5, 0], [-3, 0, 1])), 'verified');
  eq(judge(BOX, 'optimal', [0, 15], optimum([0, 15], [-3, 0, 1])), 'verified');
  eq(judge(BOX, 'optimal', [2, 8], optimum([2, 8], [-2, -1, 0])), 'verified');
  eq(judge(BOX, 'optimal', [10, 0], optimum([10, 0], [-3, 0, 0])), 'verified');
  eq(judge(BOX, 'optimal', [10, 0], optimum([10, 0], [-3, 0, 1, 0])), 'verified');
});

test('certify: an unbounded proof needs a feasible point and a ray that keeps every rule, one rule at a time', () => {
  const ASK = 'x >= 1\nmaximize x';
  eq(judge(ASK, 'unbounded', [1], { kind: 'lp-unbounded', x: ['1'], ray: ['1'] }), 'exact');
  eq(judge(ASK, 'unbounded', [0], { kind: 'lp-unbounded', x: ['0'], ray: ['1'] }), 'verified');
  eq(judge(ASK, 'unbounded', [1], { kind: 'lp-unbounded', x: ['1'], ray: ['-1'] }), 'verified');
  eq(judge(ASK, 'unbounded', [1], { kind: 'lp-unbounded', x: ['1'], ray: ['0'] }), 'verified');
  const DOWN = 'x + y = 4\nx - y <= 1\nminimize x';
  const at = ['5/2', '3/2'];
  eq(judge(DOWN, 'unbounded', [2.5, 1.5], { kind: 'lp-unbounded', x: at, ray: ['-1', '1'] }), 'exact');
  eq(judge(DOWN, 'unbounded', [2.5, 1.5], { kind: 'lp-unbounded', x: at, ray: ['-1', '-1'] }), 'verified');
  eq(judge(DOWN, 'unbounded', [0, 0], { kind: 'lp-unbounded', x: ['0', '0'], ray: ['-1', '1'] }), 'verified');
  eq(judge(DOWN, 'unbounded', [2.5, 1.5], { kind: 'lp-unbounded', x: at, ray: ['1', '-1'] }), 'verified');
});

test('certify: an equality row is held exactly in a feasibility proof', () => {
  const text = 'a + b = 10\na - b = 2';
  eq(judge(text, 'solved', [6, 4], { kind: 'lp-feasible', x: ['6', '4'] }), 'exact');
  eq(judge(text, 'solved', [1, 1], { kind: 'lp-feasible', x: ['1', '1'] }), 'verified');
  eq(judge('x + y <= 10', 'solved', [20, 0], { kind: 'lp-feasible', x: ['20', '0'] }), 'verified');
  eq(judge('x + y >= 10', 'solved', [0, 0], { kind: 'lp-feasible', x: ['0', '0'] }), 'verified');
  eq(judge('x + y <= 10', 'solved', [0, 0], { kind: 'lp-feasible', x: ['0', '0'] }), 'exact');
  eq(judge('x + y >= 10', 'solved', [20, 0], { kind: 'lp-feasible', x: ['20', '0'] }), 'exact');
});

test('certify: a Farkas proof is judged row by row: structure, signs, vanishing sum and sign of the total', () => {
  const text = 'x + y <= 1\nx + y >= 3';
  const proof = (u, rows) => ({ kind: 'lp-infeasible', u, rows });
  eq(judge(text, 'infeasible', [0, 0], proof(['1', '-1'], [{ row: 0 }, { row: 1 }])), 'exact');
  eq(judge(text, 'infeasible', [0, 0], proof(['0', '1', '-1'], [{ row: 0 }, { row: 0 }, { row: 1 }])), 'verified');
  eq(judge(text, 'infeasible', [0, 0], proof(['1'], [{ row: 7 }])), 'verified');
  eq(judge(text, 'infeasible', [0, 0], proof(['1', '-1'], [{ row: 0, var: 0 }, { row: 1 }])), 'verified');
  eq(judge(text, 'infeasible', [0, 0], proof(['1', '-1', '5'], [{ row: 0 }, { row: 1 }])), 'verified');
  eq(judge(text, 'infeasible', [0, 0], proof(['1', '-2'], [{ row: 0 }, { row: 1 }])), 'verified');
  const feasible = 'x + y >= 1\nx + y <= 3';
  eq(judge(feasible, 'infeasible', [0, 0], proof(['1', '-1'], [{ row: 0 }, { row: 1 }])), 'verified');
  eq(judge(feasible, 'infeasible', [0, 0], proof(['-1', '1'], [{ row: 0 }, { row: 1 }])), 'verified');
});

test('certify: the displayed point is compared relative to its size and must have the proved length', () => {
  const text = 'a + b = 2000000\na - b = 2';
  const cert = { kind: 'lp-feasible', x: ['1000001', '999999'] };
  eq(judge(text, 'solved', [1000001 * (1 + 1e-10), 999999], cert), 'exact');
  eq(judge(text, 'solved', [1000001 * (1 + 1e-7), 999999], cert), 'verified');
  eq(judge(text, 'solved', [1000001, 999999, 5], cert), 'verified');
});

test('certify: a power with a fractional exponent, a power of an unknown or a whole-number sheet is never read as a linear one', () => {
  const root = judge('x^0.5 <= 2\nmaximize x', 'optimal', [2], optimum([2], [-1]));
  eq(root === 'exact', false);
  const square = judge('x^2 <= 4\nmaximize x', 'unbounded', [0], { kind: 'lp-unbounded', x: ['0'], ray: ['1'] }, { ...CTX, sheetClass: 'nonlinear' });
  eq(square === 'exact', false);
  const whole = judge('x <= 4.5\nx is whole\nmaximize x', 'optimal', [4.5], optimum([4.5], [-1]).constructor === Object ? { kind: 'lp-optimal', x: ['9/2'], y: ['-1'] } : null);
  eq(whole === 'exact', false);
  const relaxed = judge('x <= 4.5\nmaximize x', 'optimal', [4.5], { kind: 'lp-optimal', x: ['9/2'], y: ['-1'] });
  eq(relaxed, 'exact');
});

test('certify: cancelling terms, zero factors, powers of zero and one, and divisions by negative constants are read exactly', () => {
  eq(judge('(x - x) * y + x <= 4\nmaximize x', 'optimal', [4, 0], { kind: 'lp-optimal', x: ['4', '0'], y: ['-1'] }), 'exact');
  eq(judge('(0 * x) * y + y <= 3\nmaximize y', 'optimal', [0, 3], { kind: 'lp-optimal', x: ['0', '3'], y: ['-1'] }), 'exact');
  eq(judge('x / -2 >= -3', 'solved', [0], { kind: 'lp-feasible', x: ['0'] }), 'exact');
  eq(judge('x / -2 >= -3', 'solved', [8], { kind: 'lp-feasible', x: ['8'] }), 'verified');
  eq(judge('x + 0 / -2 >= 1', 'solved', [0], { kind: 'lp-feasible', x: ['0'] }), 'verified');
  eq(judge('x + 0 / -2 >= 1', 'solved', [1], { kind: 'lp-feasible', x: ['1'] }), 'exact');
  eq(judge('x + 0 / -2 <= 1', 'solved', [2], { kind: 'lp-feasible', x: ['2'] }), 'verified');
  const sheets = ['y + 0 * x <= 3\nx >= 0\nx <= 0\nmaximize y', 'x^1 + 2^0 * y <= 3^2\nx >= 0\ny >= 0\nmaximize x + y', 'x / -2 >= -3\nx >= 0\nmaximize x', 'x / (0 - 4) >= -0.5\nx >= 0\nmaximize x'];
  for (const text of sheets) {
    const c = exactCase(text);
    ok(c !== null, text);
    eq(trustOf(c), 'exact', text);
  }
});

test('certify: a model or result that cannot be read is a refusal, not an error', () => {
  const c = exactCase('x + y <= 10\nx >= 2\ny >= 0\nmaximize 3*x + 2*y');
  const good = optimum([10, 0], [-3, 0, 1]);
  eq(certify({ ...c.M, cons: null }, { status: 'optimal', x: [10, 0], resid: 0 }, good, CTX), 'verified');
  eq(certify({ ...c.M, defs: undefined }, { status: 'optimal', x: [10, 0], resid: 0 }, good, CTX), 'verified');
  eq(certify({ ...c.M, ints: null }, { status: 'optimal', x: [10, 0], resid: 0 }, good, CTX), 'verified');
  eq(certify({ ...c.M, cons: [{ la: null, ra: null, op: '<' }] }, { status: 'optimal', x: [10, 0], resid: 0 }, good, CTX), 'verified');
  eq(certify(c.M, { status: 'optimal', x: null, resid: 0 }, good, CTX), 'verified');
  eq(certify(c.M, { status: 'optimal', x: [10, 0], resid: 0 }, { kind: 'lp-optimal', x: null, y: null }, CTX), 'verified');
});

test('certify: a power that would grow past 20000 bits is refused at once, before it is computed', () => {
  const M = build('x <= (1.0000000001^250)^500\nmaximize x');
  const started = performance.now();
  const trust = certify(M, { status: 'optimal', x: [1], resid: 0 }, { kind: 'lp-optimal', x: ['1'], y: ['-1'] }, CTX);
  ok(performance.now() - started < 3000, 'took ' + Math.round(performance.now() - started) + ' ms');
  eq(trust === 'exact', false);
});
