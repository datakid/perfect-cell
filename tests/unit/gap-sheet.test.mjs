import { test, eq, ok, throws } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { Budget } from '../../src/engine/budget.js';
import { gapProblem, findGap, refine } from '../../src/engine/solvers/gap-sheet.js';
import { provesGap } from '../../src/engine/audit/enclosure.js';
import { checkCertificate } from '../oracle/check-cert.mjs';
import { rng } from '../lib/random-qp.mjs';
import { Q } from '../../src/engine/num/rational.js';

const gap = sheet => findGap(build(sheet), new Budget(Infinity));
const bare = sheet => sheet.split('\n').filter(l => !/between|^[a-z] [<>]=? /.test(l)).join('\n');
const both = (sheet, cert, maxBoxes = 4000) => {
  const oracle = checkCertificate(bare(sheet), cert, { maxBoxes });
  ok(!oracle.unsupported, oracle.reason);
  return [provesGap(build(sheet), cert, maxBoxes), oracle.ok];
};
const grid = (f, lo, hi) => {
  let best = Infinity;
  for (let i = 0; i <= 200000; i++) best = Math.min(best, f(lo + (hi - lo) * i / 200000));
  return best;
};

const SHEETS = [
  ['minimize x^4 + x^2 - 3*x\nx between -2 and 2', x => x ** 4 + x * x - 3 * x, -2, 2, 1],
  ['minimize x^4 - 3*x^2 + x\nx between -3 and 3', x => x ** 4 - 3 * x * x + x, -3, 3, 1],
  ['minimize 1/x + x\nx between 0.5 and 4', x => 1 / x + x, 0.5, 4, 1],
  ['maximize 3*x - x^4\nx between -2 and 2', x => 3 * x - x ** 4, -2, 2, -1]
];

test('only a goal over single-unknown bounds is taken, with at most four unknowns', () => {
  const p = gapProblem(build('minimize x^4 + y\nx between 0 and 2\ny >= -1\ny <= 3'));
  eq([p.n, p.lo, p.hi, p.sign], [2, [0, -1], [2, 3], 1]);
  eq(gapProblem(build('maximize x^3\n-x >= -2\nx >= 0')).sign, -1);
  for (const sheet of ['x^2 = 2\nx between 0 and 2', 'minimize x^4\nx >= 0', 'minimize x^4\nx between 2 and 1', 'minimize x^4 + y\nx between 0 and 2\nx + y <= 3\ny between 0 and 1', 'minimize x^4\nx between 0 and 2\nx^2 <= 3', 'minimize x^4 + y^4\nx between 0 and 2\ny between 0 and 2\nx + y = 1', 'whole x\nminimize x^4\nx between 0 and 5', 'minimize x^4\nx between 0 and 2\n$$$', 'x + 1 = 2', 'x >= 0\nx <= 2', 'minimize x^4\nx between 0.1 and 0.10000000000000000001', '']) {
    eq(gapProblem(build(sheet)), null, sheet);
  }
  const five = ['a', 'b', 'c', 'd', 'f'];
  eq(gapProblem(build('minimize ' + five.map(v => v + '^4').join(' + ') + '\n' + five.map(v => v + ' between 0 and 1').join('\n'))), null);
  const four = five.slice(0, 4);
  eq(gapProblem(build('minimize ' + four.map(v => v + '^4').join(' + ') + '\n' + four.map(v => v + ' between 0 and 1').join('\n'))).n, 4);
});

test('bounds that are not whole binary fractions give a box that covers them and an inner box that is inside them', () => {
  const p = gapProblem(build('minimize x^4 + x^2 - 3*x\nx between 0.1 and 2.9999'));
  ok(Q.cmp(Q.fromDouble(p.lo[0]), Q.fromDecimal('0.1')) < 0 && Q.cmp(Q.fromDouble(p.hi[0]), Q.fromDecimal('2.9999')) > 0);
  ok(Q.cmp(Q.fromDouble(p.inner.lo[0]), Q.fromDecimal('0.1')) > 0 && Q.cmp(Q.fromDouble(p.inner.hi[0]), Q.fromDecimal('2.9999')) < 0);
  ok(p.lo[0] < p.inner.lo[0] && p.inner.hi[0] < p.hi[0] && p.lo[0] > 0.0999999 && p.hi[0] < 2.99991);
  for (const sheet of ['minimize x^4 + x^2 - 3*x\nx between 0.1 and 2.9999', 'minimize x^4 + x^2 - 3*x\nx between -0.1 and 0.3', 'minimize 0 + (x - 0.7)^4 + y^2\nx between 0.2 and 0.9\ny between -0.3 and 0.1']) {
    const found = gap(sheet);
    ok(found.settled, sheet);
    eq(both(sheet, found.certificate), [true, true], sheet);
    found.x.forEach((v, j) => ok(v >= found.inner.lo[j] && v <= found.inner.hi[j], sheet));
  }
});

test('the bound and the value bracket the true minimum and both checkers accept the certificate', () => {
  for (const [sheet, f, lo, hi, dir] of SHEETS) {
    const found = gap(sheet);
    ok(found.settled, sheet);
    const truth = grid(x => dir * f(x), lo, hi);
    ok(found.lower <= truth + 1e-12 && truth <= found.upper + 1e-7, sheet + ' ' + [found.lower, truth, found.upper]);
    ok(found.gap >= found.upper - found.lower && found.gap <= found.tolerance && found.tolerance <= 2e-4 * (1 + Math.abs(found.upper)), sheet);
    eq(found.certificate.kind, 'gap');
    eq(both(sheet, found.certificate), [true, true], sheet);
  }
});

test('a search that stops early still gives a certificate that both checkers accept, but is not settled', () => {
  const sheet = 'minimize x^4 + y^4 - x - y\nx between -2 and 2\ny between -2 and 2';
  const found = gap(sheet);
  eq(found.settled, false);
  ok(found.gap > 1e-4);
  eq(both(sheet, found.certificate), [true, true]);
  for (const units of [3, 30, 90]) {
    const poor = findGap(build(SHEETS[0][0]), new Budget(units));
    ok(poor === null || poor.settled === false, String(units));
  }
});

test('wrong certificates are refused by both checkers with the same verdict', () => {
  const sheet = SHEETS[1][0];
  const found = gap(sheet);
  const c = found.certificate;
  const wrong = [
    { ...c, lower: c.lower + 1e-3 },
    { ...c, lower: c.lower + 0.5 },
    { ...c, upper: c.upper - 1e-3 },
    { ...c, xUpper: [c.xUpper[0] + 0.5] },
    { ...c, xUpper: [4] },
    { ...c, lower: c.upper + 1, upper: c.upper },
    { ...c, lower: NaN },
    { ...c, upper: Infinity }
  ];
  for (const w of wrong) eq(both(sheet, w), [false, false], JSON.stringify(w));
  eq(both(sheet, c), [true, true]);
});

test('the box must cover everything the sheet allows and the point must obey every rule', () => {
  const sheet = SHEETS[0][0];
  const c = gap(sheet).certificate;
  eq(provesGap(build(sheet), { ...c, box: { lo: [-1], hi: [2] } }), false);
  eq(provesGap(build(sheet), { ...c, box: { lo: [-2], hi: [1.5] } }), false);
  eq(provesGap(build('minimize x^4 + x^2 - 3*x\nx between -2 and 2\nx <= 0.5'), c), false);
  eq(provesGap(build('minimize x^4 + x^2 - 3*x\nx between -2 and 2\nx + 0*x <= 1'), { ...c, xUpper: [1.5] }), false);
  throws(() => provesGap(build('minimize x^4 + x^2 - 3*x\nx between -2 and 2\ny >= 0'), c), 'vector');
  eq(provesGap(build('minimize x^4 + x^2 - 3*x\nx between -2 and 2\nx^2 <= 9'), c), false);
  eq(provesGap(build('minimize x^4 + x^2 - 3*x\nx between -2 and 2\n2*x = 2'), c), false);
  eq(provesGap(build('minimize x^4 + x^2 - 3*x\nx between -2 and 2\nx <= 3 - x^2'), c), false);
  eq(provesGap(build('minimize x^4 + x^2 - 3*x\nx between -2 and 2\n3 >= x + x^2'), c), false);
  const two = 'minimize x^4 + y^4\nx between 0 and 2\ny between 0 and 2\nx + y <= 3';
  eq(provesGap(build(two), { kind: 'gap', lower: 0, upper: 0, xUpper: [0, 0], box: { lo: [0, 0], hi: [2, 2] } }), false);
  eq(provesGap(build('minimize x^4 + x^2 - 3*x\nx >= -2'), { ...c, box: { lo: [-2], hi: [2] } }), false);
  eq(provesGap(build('minimize x^4 + x^2 - 3*x\nx <= 2'), { ...c, box: { lo: [-2], hi: [2] } }), false);
  throws(() => provesGap(build(sheet), { ...c, box: { lo: [-2, 0], hi: [2, 1] } }), 'vector');
  throws(() => provesGap(build(sheet), { ...c, xUpper: [] }), 'vector');
  eq(provesGap(build(sheet), { ...c, box: undefined }), false);
  eq(provesGap(build(sheet), { ...c, lower: undefined }), false);
  const narrow = 'minimize x^4 + x^2 - 3*x\nx between 1 and 2';
  const n = gap(narrow).certificate;
  const wide = { lo: [-3], hi: [3] };
  eq(provesGap(build(narrow), { ...n, box: wide }), false);
  eq(provesGap(build(narrow), { ...n, lower: n.lower - 3, box: wide }), true);
});

test('a bound that needs more boxes than the checker allows is refused', () => {
  const sheet = SHEETS[0][0];
  const c = gap(sheet).certificate;
  let a = 0, b = 1;
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2;
    if (4 * m ** 3 + 2 * m - 3 < 0) a = m;
    else b = m;
  }
  const minimum = a ** 4 + a * a - 3 * a;
  eq(provesGap(build(sheet), { ...c, lower: minimum - 1e-10 }), false);
  eq(provesGap(build(sheet), { ...c, lower: c.lower }), true);
});

test('the tightest of several bounds on one side makes the box', () => {
  const sheet = 'minimize x^4 + x^2 - 3*x\nx between -2 and 2\nx <= 1\nx >= -1';
  const found = gap(sheet);
  eq(found.certificate.box, { lo: [-1], hi: [1] });
  eq(both(sheet, found.certificate), [true, true]);
  const reversed = 'minimize x^4 + x^2 - 3*x\nx <= 1\nx >= -1\nx between -2 and 2';
  eq(both(reversed, gap(reversed).certificate), [true, true]);
});

test('a goal the exact checker cannot read is found numerically but never accepted', () => {
  const sheet = 'minimize exp(x) + x^2\nx between -2 and 2';
  const found = gap(sheet);
  ok(found.settled && Math.abs(found.x[0] + 0.3517) < 1e-3);
  throws(() => provesGap(build(sheet), found.certificate));
  eq(gap('minimize x^4 + sin(x)\nx between -1 and 1').certificate.kind, 'gap');
  for (const doubtful of ['minimize sqrt(x)\nx between -1 and 4', 'minimize 1/x + x\nx between -1 and 2', 'minimize ln(x) + x\nx between -1 and 4', 'minimize sqrt(x)\nx between -4 and 1']) eq(gap(doubtful), null, doubtful);
  const root = gap('minimize sqrt(x) + x^2\nx between 0 and 4');
  ok(root.settled && root.lower <= 0 && root.upper >= 0 && root.upper < 1e-3);
});

test('random polynomial goals: the verdict equals the oracle verdict for true and for shifted certificates', () => {
  const r = rng(5150);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  let accepted = 0, refused = 0;
  for (let t = 0; t < 10; t++) {
    const c4 = int(1, 3), c3 = int(-2, 2), c2 = int(-4, 4), c1 = int(-5, 5);
    const dir = r() < 0.5 ? 'minimize' : 'maximize';
    const sign = dir === 'minimize' ? '0 + ' : '0 - ';
    const sheet = dir + ' ' + sign + '(' + c4 + '*x^4 + ' + '(' + c3 + ')*x^3 + (' + c2 + ')*x^2 + (' + c1 + ')*x)\nx between -3 and 3';
    const found = gap(sheet);
    if (!found) continue;
    const shifts = [0, -1e-3, 1e-3, 2];
    for (const shift of shifts) {
      const cert = { ...found.certificate, lower: found.certificate.lower + shift };
      const v = both(sheet, cert);
      eq(v[0], v[1], sheet + ' ' + shift);
      v[0] ? accepted++ : refused++;
    }
    const high = { ...found.certificate, upper: found.certificate.upper - 1e-3 };
    const w = both(sheet, high);
    eq(w[0], w[1], sheet);
  }
  ok(accepted >= 15 && refused >= 15, accepted + ' ' + refused);
});

test('the exact checker takes at most four unknowns', () => {
  const names = ['a', 'b', 'c', 'd', 'f'];
  const sheet = k => 'minimize ' + names.slice(0, k).map(v => v + '^4').join(' + ') + '\n' + names.slice(0, k).map(v => v + ' between 0 and 1').join('\n');
  const cert = k => ({ kind: 'gap', lower: 0, upper: 0, xUpper: Array(k).fill(0), box: { lo: Array(k).fill(0), hi: Array(k).fill(1) } });
  eq(provesGap(build(sheet(4)), cert(4)), true);
  eq(provesGap(build(sheet(5)), cert(5)), false);
  eq(provesGap(build('x >= 0\nx <= 2'), { ...cert(1), box: { lo: [0], hi: [2] } }), false);
  eq(provesGap(build('x^2 = 2\nx between 0 and 2'), { ...cert(1), box: { lo: [0], hi: [2] } }), false);
  eq(provesGap(build('whole x\nminimize x^4\nx between 0 and 5'), { ...cert(1), box: { lo: [0], hi: [5] } }), false);
  eq(provesGap(build('minimize x^4\nx between 0 and 5'), { ...cert(1), box: { lo: [0], hi: [5] } }), true);
});

test('a point is polished inside the exact bounds and never moved to a worse value', () => {
  const basin = 'minimize 0 + 0.01*x^2 - 1/(1 + 400*(x-3)^2)\nx between -5 and 5';
  const M = build(basin);
  const inner = { lo: [-5], hi: [5] };
  ok(Math.abs(refine(M, [2.9994], inner)[0] - 2.999925) < 1e-6);
  const capped = build('minimize 0 + 0.01*x^2 - 1/(1 + 400*(x-3)^2)\nx between -5 and 2.9999');
  const edge = gapProblem(capped).inner;
  eq(refine(capped, [2.9995], edge)[0], edge.hi[0]);
  const floor = build('minimize 0 + 0.01*x^2 - 1/(1 + 400*(x+3)^2)\nx between -2.9999 and 5');
  const bottom = gapProblem(floor).inner;
  eq(refine(floor, [-2.9995], bottom)[0], bottom.lo[0]);
  const top = build('maximize 0 - 0.01*x^2 + 1/(1 + 400*(x-3)^2)\nx between -5 and 5');
  ok(Math.abs(refine(top, [2.9994], inner)[0] - 2.999925) < 1e-6);
  const f = x => 0.01 * x * x - 1 / (1 + 400 * (x - 3) ** 2);
  const away = refine(M, [-4], inner);
  ok(f(away[0]) <= f(-4));
  eq(refine(M, [2.999925], inner).length, 1);
});
