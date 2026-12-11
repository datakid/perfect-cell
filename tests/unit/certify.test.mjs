import { test, eq, ok } from '../lib/t.mjs';
import { certify } from '../../src/engine/audit/certify.js';
import { residual } from '../../src/engine/audit/residual.js';
import { evaluate, environment } from '../../src/engine/audit/evaluate.js';
import { makeResult, toJSON, fromJSON, ENGINE_VERSION } from '../../src/engine/result.js';
import { build, solve, version } from '../../src/engine/index.js';
import { exactProblem, proveWhole } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';
import { checkCertificate } from '../oracle/check-cert.mjs';

const M = { tol: { audit: 1e-6 } };
const ctx = over => ({ completeSearch: false, convex: false, crossChecked: false, budgetHit: false, inexactInput: false, userTolOverride: false, sheetClass: 'affine', ...over });
const t = (status, resid, c, certificate = null) => certify(M, { status, resid, trust: undefined }, certificate, ctx(c));

test('rule 1: statuses without an answer carry no trust', () => {
  for (const s of ['empty', 'calc', 'false', 'ask', 'free']) eq(t(s, 0, { completeSearch: true }), null, s);
  const R = { status: 'calc', resid: 0 };
  certify(M, R, null, ctx());
  eq(R.trust, null);
});

test('rule 3: a solved answer is verified when its residual is within tolerance', () => {
  eq(t('solved', 0), 'verified');
  eq(t('solved', 1e-6), 'verified');
  eq(t('solved', 2e-6), 'unproven');
  eq(t('solved', 0, { sheetClass: 'smooth' }), 'verified');
});

test('rule 4: an optimum needs a complete search or a convex sheet', () => {
  eq(t('optimal', 0, { completeSearch: true }), 'verified');
  eq(t('optimal', 0, { convex: true }), 'verified');
  eq(t('optimal', 0), 'unproven');
  eq(t('optimal', 1e-3, { completeSearch: true }), 'unproven');
});

test('rule 5: infeasible is verified only for a finished, cross-checked linear search', () => {
  eq(t('infeasible', 5, { completeSearch: true, crossChecked: true }), 'verified');
  eq(t('infeasible', 5, { completeSearch: true }), 'unproven');
  eq(t('infeasible', 5, { crossChecked: true }), 'unproven');
  eq(t('infeasible', 5, { completeSearch: true, crossChecked: true, sheetClass: 'quadratic' }), 'unproven');
  eq(t('infeasible', 5, { completeSearch: true, crossChecked: true, sheetClass: 'constant' }), 'verified');
});

test('rule 6: unbounded is verified only for a finished linear search', () => {
  eq(t('unbounded', 0, { completeSearch: true }), 'verified');
  eq(t('unbounded', 0), 'unproven');
  eq(t('unbounded', 0, { completeSearch: true, sheetClass: 'nonsmooth' }), 'unproven');
});

test('the caps apply after the table, in order', () => {
  eq(t('optimal', 0, { completeSearch: true, budgetHit: true }), 'unproven');
  eq(t('infeasible', 5, { completeSearch: true, crossChecked: true, budgetHit: true }), 'unproven');
  eq(t('solved', 0, { budgetHit: true }), 'verified');
  eq(t('solved', 0, { inexactInput: true }), 'verified');
  eq(t('solved', 0, { userTolOverride: true }), 'verified');
  eq(t('unbounded', 0, { completeSearch: true, budgetHit: true }), 'verified');
});

test('a certificate that is not accepted changes nothing', () => {
  const c = { kind: 'lp-optimal' };
  eq(t('optimal', 0, { completeSearch: true }, c), 'verified');
  eq(t('optimal', 0, {}, c), 'unproven');
  eq(t('infeasible', 5, {}, { kind: 'lp-infeasible' }), 'unproven');
});

test('the residual of an infeasible answer does not cap its trust, that of a solved or optimal one does', () => {
  eq(t('infeasible', 0.2, { completeSearch: true, crossChecked: true }), 'verified');
  eq(t('optimal', 0.2, { completeSearch: true }), 'unproven');
  eq(t('solved', 0.2), 'unproven');
});

test('solve assigns trust through certify on real sheets', () => {
  const trust = text => solve(build(text)).trust;
  eq(trust('x + y = 10\nx - y = 2'), 'exact');
  eq(trust('maximize x + y\nx + y <= 4\nx >= 0\ny >= 0'), 'exact');
  eq(trust('x >= 3\nmaximize x'), 'exact');
  eq(trust('x + y = 10\nx >= 7\ny >= 7'), 'exact');
  eq(trust('x^2 = 2\nx >= 0'), 'verified');
  eq(trust('minimize 1 * (x - 3)^2 + (y + 1)^2'), 'unproven');
  eq(trust('x^2 = -1'), 'unproven');
  eq(trust('y <= min(x, 5000)\nmaximize y'), 'unproven');
  eq(trust('x is whole\n2x = 7'), 'exact');
  eq(trust('price is 200\ntax is 5% of price'), null);
  eq(trust('x = ?'), null);
  eq(trust(''), null);
  eq(trust('x = 1\ntolerance 1e-5\nx + y = 4'), 'exact');
  eq(trust('x = ?\nx + 0 = 1\nx + 0 = 1.0005\ntolerance 1e-3'), 'verified');
});

test('the result has exactly the contract shape, with plain arrays and note objects', () => {
  const r = solve(build('x + y = 10\nx - y = 2'));
  eq(Object.keys(r), ['v', 'status', 'trust', 'certificate', 'x', 'xq', 'E', 'f', 'fq', 'attained', 'resid', 'ranges', 'unique', 'alts', 'roots', 'gap', 'sensitivity', 'conflict', 'diagnostics', 'notes', 'method', 'work', 'nodes', 'runs', 'ms', 'proof']);
  eq(r.v, 2);
  ok(Array.isArray(r.x) && Array.isArray(r.E));
  eq(r.x, [6, 4]);
  eq(r.notes, [{ code: 'N_UNIQUE', text: 'Unique answer.' }]);
  eq([r.certificate, r.xq, r.fq, r.roots, r.gap, r.sensitivity, r.conflict], [null, null, null, null, null, null, null]);
  eq(r.attained, true);
  ok(typeof r.ms === 'number' && typeof r.method === 'string');
  eq(solve(build('')).status, 'empty');
  eq(solve(build('')).x, []);
});

test('the residual agrees with the model on a real answer and rejects a wrong one', () => {
  const m = build('x + y = 10\nx - y = 2\nx is whole');
  eq(residual(m, [6, 4]), 0);
  ok(residual(m, [6, 5]) > 0.05);
  ok(residual(m, [6.4, 3.6]) > 0.3);
  const k = build('integer x\nx >= 0\nx <= 5');
  eq(residual(k, [3]), 0);
  ok(Math.abs(residual(k, [2.5]) - 0.5) < 1e-12);
});

test('the audit evaluator reads every node kind and refuses unknown ones', () => {
  const E = [2, 3];
  const v = (n, args = {}) => evaluate({ line: 0, s: [0, 1], ...n, ...args }, E);
  const x = { t: 'var', slot: 0 }, y = { t: 'var', slot: 1 }, k = n => ({ t: 'num', v: n });
  eq(v({ t: 'add', a: x, b: y }), 5);
  eq(v({ t: 'sub', a: x, b: y }), -1);
  eq(v({ t: 'mul', a: x, b: y }), 6);
  eq(v({ t: 'div', a: x, b: y }), 2 / 3);
  eq(v({ t: 'pow', a: x, b: y }), 8);
  eq(v({ t: 'neg', a: x }), -2);
  eq(v({ t: 'pct', a: x }), 0.02);
  eq(v({ t: 'konst', key: 'pi' }), Math.PI);
  eq(v({ t: 'konst', key: 'e' }), Math.E);
  eq(v({ t: 'ref', slot: 1 }), 3);
  eq(v({ t: 'call', fn: 'min', args: [x, y, k(1)] }), 1);
  eq(v({ t: 'call', fn: 'max', args: [x, y] }), 3);
  eq(v({ t: 'call', fn: 'log', args: [k(1000)] }), 3);
  eq(v({ t: 'call', fn: 'ln', args: [k(1)] }), 0);
  for (const f of ['sqrt', 'abs', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'exp', 'round', 'floor', 'ceil', 'sign']) eq(v({ t: 'call', fn: f, args: [k(0.5)] }), Math[f](0.5), f);
  eq(Object.is(v({ t: 'neg', a: k(0) }), -0), true);
  let thrown = null;
  try { v({ t: 'name', key: 'q' }); } catch (e) { thrown = e.message; }
  eq(thrown, 'audit cannot evaluate a name node');
  const m = build('a = 3\nb = a * x\nb + y = 1');
  eq(environment(m, [2, 5])[m.idx.get('b')], 6);
});

test('JSON round trip keeps a result, including values JSON cannot hold', () => {
  const r = solve(build('x >= 3\nmaximize x'));
  const back = fromJSON(toJSON(r, 'x >= 3\nmaximize x'));
  eq(JSON.stringify({ ...back, ms: 0 }), JSON.stringify({ ...r, ms: 0 }));
  const odd = { ...r, x: [NaN, Infinity, -Infinity, 0], f: -0, resid: 1e-300 };
  const again = fromJSON(toJSON(odd));
  eq(Number.isNaN(again.x[0]), true);
  eq(again.x.slice(1), [Infinity, -Infinity, 0]);
  eq(Object.is(again.f, 0), true);
  eq(again.resid, 1e-300);
  const doc = JSON.parse(toJSON(r, 'sheet text'));
  eq([doc.format, doc.v, doc.engine, doc.sheet], ['perfect-cell', 2, ENGINE_VERSION, 'sheet text']);
  eq(version, ENGINE_VERSION);
  eq(ENGINE_VERSION, '2.0.0');
  let bad = null;
  try { fromJSON('{"format":"other","v":2}'); } catch (e) { bad = e.message; }
  eq(bad, 'not a perfect-cell result');
  try { fromJSON('{"format":"perfect-cell","v":1}'); bad = null; } catch (e) { bad = e.message; }
  eq(bad, 'not a perfect-cell result');
});

test('makeResult copies typed arrays and alternative points', () => {
  const m = build('a + b = 10\na * b = 21');
  const R = { alts: [{ x: new Float64Array([3, 7]), f: 0 }], notes: [], work: 5, nodes: 0, runs: 2 };
  const r = makeResult(m, R, 'solved', new Float64Array([7, 3]), m.run([7, 3]), 1.5);
  eq(r.alts, [{ x: [3, 7] }]);
  eq(r.x, [7, 3]);
  eq(r.E, [7, 3]);
  eq([r.ms, r.work, r.runs, r.method, r.ranges, r.unique], [1.5, 5, 2, '', null, null]);
});

const prove = (sheet, tamper) => {
  const model = build(sheet);
  const R = solve(model);
  const cert = proveWhole(exactProblem(model), model.ints, R.status === 'infeasible' ? null : R.x, new Budget(2e6));
  if (tamper) tamper(cert);
  const trust = certify(model, { ...R }, cert, ctx({ completeSearch: true, crossChecked: true }));
  return { cert, trust, oracle: checkCertificate(sheet, cert).ok };
};
const WHOLE = 'x is whole\ny is whole\n3*x + 5*y <= 16\n2*x + y <= 7\nx >= 0\ny >= 0\nmaximize 2*x + 3*y';
const NONE = 'x is whole\n2*x = 7';

test('whole-number certificates are accepted by the checker and by the oracle', () => {
  for (const sheet of [WHOLE, NONE]) {
    const got = prove(sheet);
    eq(got.cert.kind, 'milp');
    eq([got.trust, got.oracle], ['exact', true]);
  }
});

test('damaged whole-number certificates are not accepted', () => {
  const damage = [
    c => c.leaves.pop(),
    c => { c.x = null; },
    c => { c.x = c.x.map(() => '0'); },
    c => { for (const leaf of c.leaves) if (leaf.cert.y) leaf.cert.y = leaf.cert.y.map(() => '0'); },
  ];
  for (const tamper of damage) eq(prove(WHOLE, tamper).trust === 'exact', false);
  eq(prove(NONE, c => c.leaves.pop()).trust === 'exact', false);
});
