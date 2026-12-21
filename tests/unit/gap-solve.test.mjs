import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { certify } from '../../src/engine/audit/certify.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { exactQuadratic, solveExact, certificateOf } from '../../src/engine/solvers/lp/exact.js';
import { findGap } from '../../src/engine/solvers/gap-sheet.js';
import { checkCertificate } from '../oracle/check-cert.mjs';

const GOALS = [
  ['minimize x^4 + x^2 - 3*x\nx between -2 and 2', x => x ** 4 + x * x - 3 * x, -2, 2],
  ['minimize x^4 - 3*x^2 + x\nx between -3 and 3', x => x ** 4 - 3 * x * x + x, -3, 3],
  ['minimize 1/x + x\nx between 0.5 and 4', x => 1 / x + x, 0.5, 4],
  ['maximize 3*x - x^4\nx between -2 and 2', x => 3 * x - x ** 4, -2, 2]
];

test('a goal over a box answers enclosed, with the gap and the box, and the answer lies inside the gap', () => {
  for (const [sheet, f, lo, hi] of GOALS) {
    const r = solve(build(sheet));
    eq([r.status, r.trust], ['optimal', 'enclosed'], sheet);
    const v = f(r.x[0]);
    ok(r.gap.lower <= v + 1e-9 && v <= r.gap.upper + 1e-9, sheet + ' ' + [r.gap.lower, v, r.gap.upper]);
    ok(r.gap.upper - r.gap.lower <= 3e-4 * (1 + Math.abs(v)), sheet);
    eq(r.gap.box, { lo: [lo], hi: [hi] });
  }
});

test('the answer of a goal with several local minima is the global one', () => {
  const r = solve(build('minimize x^4 - 3*x^2 + x\nx between -3 and 3'));
  ok(Math.abs(r.x[0] + 1.3008) < 1e-3, String(r.x[0]));
  const m = solve(build('minimize 0 + x^4 - 8*x^2 + 2*x + 5*y^2\nx between -3 and 3\ny between -1 and 1'));
  ok(m.x[0] < -1.9 && m.x[0] > -2.1, String(m.x));
});

test('a narrow basin that the local search misses is found, enclosed, and the point is polished', () => {
  const one = solve(build('minimize 0 + 0.01*x^2 - 1/(1 + 400*(x-3)^2)\nx between -5 and 5'));
  eq(one.trust, 'enclosed');
  ok(Math.abs(one.x[0] - 2.99992500135383) < 1e-9, String(one.x[0]));
  eq(one.notes.some(n => n.code === 'N_STARTS_AGREE'), false);
  eq(solve(build('minimize x^4 + x^2 - 3*x\nx between -2 and 2')).notes.some(n => n.code === 'N_STARTS_AGREE'), true);
  const two = solve(build('minimize 0 + 0.01*x^2 - 1/(1 + 100*(x-3.7)^2) - 1/(1 + 100*(x+2.3)^2)\nx between -5 and 5'));
  eq(two.trust, 'enclosed');
  ok(Math.abs(two.x[0] + 2.2998) < 1e-3, String(two.x[0]));
  const wells = solve(build('minimize x^4 - 16*x^2 + 5*x\nx between -5 and 5'));
  eq(wells.trust, 'enclosed');
  ok(Math.abs(wells.x[0] + 2.9035) < 1e-3, String(wells.x[0]));
  ok(wells.gap.upper - wells.gap.lower < 1e-2);
});

test('a basin whose minimum lies on the bound answers on the bound, and a maximum is polished the same way', () => {
  const upper = solve(build('minimize 0 + 0.01*x^2 - 1/(1 + 400*(x-3)^2)\nx between -5 and 2.9999'));
  eq(upper.trust, 'enclosed');
  ok(upper.x[0] <= 2.9999 && upper.x[0] > 2.99989, String(upper.x[0]));
  const lower = solve(build('minimize 0 + 0.01*x^2 - 1/(1 + 400*(x+3)^2)\nx between -2.9999 and 5'));
  eq(lower.trust, 'enclosed');
  ok(lower.x[0] >= -2.9999 && lower.x[0] < -2.99989, String(lower.x[0]));
  const top = solve(build('maximize 0 - 0.01*x^2 + 1/(1 + 400*(x-3)^2)\nx between -5 and 5'));
  eq(top.trust, 'enclosed');
  ok(Math.abs(top.x[0] - 2.999925) < 1e-5, String(top.x[0]));
  ok(top.gap.lower <= 0.9100023 && top.gap.upper >= 0.9100022 && top.gap.lower < top.gap.upper);
});

test('goals with exp are enclosed with the assumption note, and a search that cannot close gets the gap, a note and no stronger label', () => {
  const exp = solve(build('minimize exp(x) + x^2\nx between -2 and 2'));
  eq([exp.status, exp.trust], ['optimal', 'enclosed']);
  ok(Math.abs(exp.x[0] + 0.3517) < 1e-3);
  eq(exp.notes.some(n => n.code === 'N_ENCLOSED_ASSUMPTION'), true);
  const plain = solve(build('minimize 0 + x^2 + 1/(1 + x^2)\nx between -2 and 2'));
  eq([plain.trust, plain.notes.some(n => n.code === 'N_ENCLOSED_ASSUMPTION')], ['enclosed', false]);
  const ring = solve(build('minimize x + y\nx^2 + y^2 <= 1\nx between -2 and 2\ny between -2 and 2'));
  eq(ring.trust === 'enclosed', false);
  ok(ring.gap.lower <= -Math.SQRT2 && -Math.SQRT2 <= ring.gap.upper && ring.gap.upper - ring.gap.lower > 1e-6);
  eq(ring.notes.some(n => n.code === 'N_GAP_OPEN'), true);
  ok(ring.x[0] + ring.x[1] < -1.41);
  eq(solve(build('minimize x^4 + x^2 - 3*x\nx >= -2')).gap, null);
});

test('certify takes a gap only when it is proven and the reported answer lies inside it', () => {
  const sheet = GOALS[0][0];
  const M = build(sheet);
  const c = findGap(M, new Budget(Infinity)).certificate;
  const trust = (cert, x) => certify(M, { status: 'optimal', x, resid: 0 }, cert, { completeSearch: false, convex: false, sheetClass: 'nonlinear' });
  eq(trust(c, [0.72808]), 'enclosed');
  eq(trust({ ...c, lower: c.lower + 1e-2 }, [0.72808]) === 'enclosed', false);
  eq(trust({ ...c, upper: c.upper - 1e-2 }, [0.72808]) === 'enclosed', false);
  eq(trust(c, [1.5]) === 'enclosed', false);
  eq(trust(c, [0.72808, 1]) === 'enclosed', false);
  eq(trust(c, undefined) === 'enclosed', false);
  eq(trust(c, null) === 'enclosed', false);
  const narrow = build('minimize x^4 + x^2 - 3*x\nx between 1 and 2');
  const cn = findGap(narrow, new Budget(Infinity)).certificate;
  const trustN = x => certify(narrow, { status: 'optimal', x, resid: 0 }, cn, { completeSearch: false, convex: false, sheetClass: 'nonlinear' });
  eq(trustN([1]), 'enclosed');
  eq(trustN([0.72808]) === 'enclosed', false);
  eq(trust({ ...c, box: { lo: [-1], hi: [2] } }, [0.72808]) === 'enclosed', false);
  const status = certify(M, { status: 'solved', x: [0.72808], resid: 0 }, c, { sheetClass: 'nonlinear' });
  eq(status === 'enclosed', false);
});

test('an infeasible sheet with a quadratic goal is proven exactly and names the lines that clash', () => {
  for (const sheet of ['minimize x^2\nx >= 5\nx <= 3', 'minimize x^2 + y^2\nx + y >= 5\nx + y <= 3\nx >= 0', 'maximize 0 - x^2\nx >= 2\nx <= 1', 'minimize x^2 - y^2\nx + y >= 5\nx + y <= 3']) {
    const r = solve(build(sheet));
    eq([r.status, r.trust], ['infeasible', 'exact'], sheet);
    ok(r.conflict && r.conflict.lines.length >= 2, sheet);
  }
  const ok2 = solve(build('minimize x^2 + y^2\nx + y >= 3\nx >= 0\ny >= 0'));
  eq([ok2.status, ok2.conflict === undefined || ok2.conflict === null], ['optimal', true]);
});

test('the infeasibility certificate of a quadratic sheet is checked exactly and a wrong one is refused', () => {
  const sheet = 'minimize x^2\nx >= 5\nx <= 3';
  const M = build(sheet);
  const quad = exactQuadratic(M);
  const rows = { n: quad.n, rows: quad.rows, lo: quad.lo, hi: quad.hi, c: quad.c.map(() => Q.from(0)) };
  const cert = certificateOf(rows, solveExact(rows, new Budget(Infinity)));
  eq(cert.kind, 'lp-infeasible');
  const trust = c => certify(M, { status: 'infeasible', x: [], resid: 0 }, c, { completeSearch: false, crossChecked: false, sheetClass: 'quadratic' });
  eq(trust(cert), 'exact');
  eq(trust({ ...cert, u: ['1', '1'] }) === 'exact', false);
  eq(trust({ ...cert, u: ['-1', '2'] }) === 'exact', false);
  eq(trust({ ...cert, u: cert.u.map(() => '0') }) === 'exact', false);
  const oracle = checkCertificate(sheet.split('\n').slice(1).join('\n'), cert);
  ok(oracle.ok, JSON.stringify(oracle));
  eq(checkCertificate('x >= 5\nx <= 3', { ...cert, u: ['1', '1'] }).ok, false);
});

test('a convex goal over any region is verified because a local optimum is global, and a goal that is not convex is not', () => {
  for (const sheet of ['minimize exp(x) + x^2', 'minimize x^4 + x^2 - 3*x\nx >= -2', 'minimize (x-3)^4 + (y+1)^2', 'maximize 0 - exp(x) - x^2', 'minimize sqrt(x^2 + 1) + y^2\nx + y >= -1']) {
    const r = solve(build(sheet));
    eq([r.status, r.trust === 'verified' || r.trust === 'enclosed' || r.trust === 'exact'], ['optimal', true], sheet);
  }
  eq(solve(build('minimize exp(x) + x^2')).trust, 'verified');
  eq(solve(build('minimize x^4 + x^2 - 3*x\nx >= -2')).trust, 'verified');
  const wavy = solve(build('minimize sin(x) + x^2/20'));
  eq(wavy.trust === 'verified' || wavy.trust === 'exact', false);
  eq(solve(build('minimize x^3 - 3*x\nx >= -1')).trust === 'verified', false);
  eq(solve(build('y <= min(x, 5000)\nmaximize y')).trust, 'unproven');
  eq(solve(build('minimize abs(x - 2) + x^2')).trust === 'verified', false);
});
