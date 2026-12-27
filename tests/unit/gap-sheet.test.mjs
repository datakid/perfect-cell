import { test, eq, ok, throws } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { Budget } from '../../src/engine/budget.js';
import { gapProblem, findGap, refine } from '../../src/engine/solvers/gap-sheet.js';
import { provesGapFloat } from '../../src/engine/audit/floatproof.js';
import { checkCertificate } from '../oracle/check-cert.mjs';
import { rng } from '../lib/random-qp.mjs';
import { Q } from '../../src/engine/num/rational.js';

const gap = sheet => findGap(build(sheet), new Budget(Infinity));
const bare = sheet => sheet.split('\n').filter(l => !/between|^[a-z] [<>]=? /.test(l)).join('\n');
const proves = (sheet, cert) => provesGapFloat(build(sheet), cert);
const grid = (f, lo, hi) => {
  let best = Infinity;
  for (let i = 0; i <= 200000; i++) best = Math.min(best, f(lo + (hi - lo) * i / 200000));
  return best;
};

const SHEETS = [
  ['minimize x^4 + x^2 - 3*x\nx between -2 and 2', x => x ** 4 + x * x - 3 * x, -2, 2, 1],
  ['minimize x^4 - 3*x^2 + x\nx between -3 and 3', x => x ** 4 - 3 * x * x + x, -3, 3, 1],
  ['minimize 1/x + x\nx between 0.5 and 4', x => 1 / x + x, 0.5, 4, 1],
  ['maximize 3*x - x^4\nx between -2 and 2', x => 3 * x - x ** 4, -2, 2, -1],
  ['minimize x^4 - 16*x^2 + 5*x\nx between -5 and 5', x => x ** 4 - 16 * x * x + 5 * x, -5, 5, 1],
  ['minimize exp(x) - 2*x\nx between -5 and 5', x => Math.exp(x) - 2 * x, -5, 5, 1],
  ['minimize sin(5*x) + x^2/10\nx between -6 and 6', x => Math.sin(5 * x) + x * x / 10, -6, 6, 1]
];

test('a goal with any rows but equalities is taken, with at most eight unknowns, and open sides stay open', () => {
  const p = gapProblem(build('minimize x^4 + y\nx between 0 and 2\ny >= -1\ny <= 3'));
  eq([p.n, p.lo, p.hi, p.sign, p.rest.length], [2, [0, -1], [2, 3], 1, 0]);
  eq(gapProblem(build('maximize x^3\n-x >= -2\nx >= 0')).sign, -1);
  const open = gapProblem(build('minimize 0 - y\ny <= 10\nx between 0 and 6000\ny <= abs(x - 3000)'));
  eq([open.lo[0], open.lo[1] <= 0, open.hi[0] >= 10, open.hi[1] >= 6000, open.rest.length], [-Infinity, true, true, true, 1]);
  for (const sheet of ['x^2 = 2\nx between 0 and 2', 'minimize x^4\nx between 2 and 1', 'minimize x^4 + y^4\nx between 0 and 2\ny between 0 and 2\nx + y = 1', 'whole x\nminimize x^4\nx between 0 and 5', 'minimize x^4\nx between 0 and 2\n$$$', 'x + 1 = 2', 'minimize x^4 + y^4\nx between 0 and 2\ny between 0 and 2\n2*x = 2', 'x >= 0\nx <= 2', 'minimize x^4\nx between 0.1 and 0.10000000000000000001', '']) {
    eq(gapProblem(build(sheet)), null, sheet);
  }
  const five = ['a', 'b', 'c', 'd', 'f', 'g', 'h', 'k', 'm'];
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
    eq(proves(sheet, found.certificate), true, sheet);
    found.x.forEach((v, j) => ok(v >= found.inner.lo[j] && v <= found.inner.hi[j], sheet));
  }
});

test('the bound and the value bracket the true minimum at the sheet tolerance and the float checker accepts the certificate', () => {
  for (const [sheet, f, lo, hi, dir] of SHEETS) {
    const found = gap(sheet);
    ok(found.settled, sheet);
    const truth = grid(x => dir * f(x), lo, hi);
    ok(found.lower <= truth + 1e-12 && truth <= found.upper + 1e-7, sheet + ' ' + [found.lower, truth, found.upper]);
    ok(found.gap >= found.upper - found.lower && found.gap <= found.tolerance && found.tolerance <= 2e-6 * (1 + Math.abs(found.upper)), sheet);
    eq(found.certificate.kind, 'gap');
    eq(proves(sheet, found.certificate), true, sheet);
  }
});

test('goals with several wells, a jump or two unknowns settle too', () => {
  for (const sheet of ['minimize x^6 - 5*x^4 + 4*x^2 + x\nx between -3 and 3', 'minimize x^4 + y^4 - x - y\nx between -2 and 2\ny between -2 and 2', 'maximize floor(x) - x/10\nx between 0 and 9.5', 'minimize 0 + x^4 - 16*x^2 + 5*x + y^4 - 16*y^2 + 5*y\nx between -5 and 5\ny between -5 and 5']) {
    const found = gap(sheet);
    ok(found.settled, sheet);
    eq(proves(sheet, found.certificate), true, sheet);
  }
  const top = gap('maximize floor(x) - x/10\nx between 0 and 9.5');
  ok(Math.abs(-top.lower - 8.1) < 1e-4 && -top.upper <= 8.1 + 1e-6 && -top.lower >= 8.1 - 1e-4, [top.lower, top.upper].join());
});

test('rows beyond the bounds are kept, open sides are allowed, and the point lands on a clean value', () => {
  const sheet = 'y <= abs(x - 3000)\ny <= 10\nmaximize y\nx between 0 and 6000';
  const found = gap(sheet);
  eq([found.settled, found.x], [true, [10, 0]]);
  ok(found.gap < 1e-9);
  eq(found.certificate.box.lo[0], -Infinity);
  eq(proves(sheet, found.certificate), true);
  eq(proves(sheet, { ...found.certificate, xUpper: [10, 3000] }), false);
  eq(proves(sheet, { ...found.certificate, xUpper: [10.5, 0] }), false);
  eq(proves(sheet, { ...found.certificate, lower: found.certificate.lower + 0.5 }), false);
  eq(proves(sheet, { ...found.certificate, box: { lo: [0, 0], hi: [10, 6000] } }), false);
  const ring = 'minimize x + y\nx^2 + y^2 <= 1\nx between -2 and 2\ny between -2 and 2';
  const disc = gap(ring);
  ok(!disc.settled && disc.lower <= -Math.SQRT2 && -Math.SQRT2 <= disc.upper + 1e-12 && disc.upper < -1.414, [disc.lower, disc.upper].join());
  eq(proves(ring, disc.certificate), true);
  const half = gap('minimize x^4\nx >= 0');
  ok(half.settled && half.lower <= 0 && half.upper >= 0 && half.upper < 1e-6);
  eq(proves('minimize x^4\nx >= 0', half.certificate), true);
  eq(gap('minimize 0 - x^4\nx >= 0'), null);
  eq(gap('minimize 0 - x\nx >= 0'), null);
});

test('a search that stops early still gives a certificate that the checker accepts, but is not settled', () => {
  const sheet = 'minimize x^6 - 5*x^4 + 4*x^2 + x\nx between -3 and 3';
  for (const units of [3, 30, 90]) {
    const poor = findGap(build(sheet), new Budget(units));
    ok(poor === null || poor.settled === false, String(units));
    if (poor) eq(proves(sheet, poor.certificate), true, String(units));
  }
});

test('wrong certificates are refused', () => {
  const sheet = SHEETS[1][0];
  const c = gap(sheet).certificate;
  const wrong = [
    { ...c, lower: c.lower + 1e-3 },
    { ...c, lower: c.lower + 0.5 },
    { ...c, upper: c.upper - 1e-3 },
    { ...c, xUpper: [c.xUpper[0] + 0.5] },
    { ...c, xUpper: [4] },
    { ...c, lower: NaN },
    { ...c, lower: -Infinity },
    { ...c, upper: Infinity },
    { ...c, box: undefined },
    { ...c, lower: undefined }
  ];
  for (const w of wrong) eq(proves(sheet, w), false, JSON.stringify(w));
  eq(proves(sheet, c), true);
  eq(proves(sheet, { ...c, box: { lo: [-3, 0], hi: [3, 1] } }), false);
  eq(proves(sheet, { ...c, xUpper: [] }), false);
  eq(proves(sheet, { ...c, xUpper: [NaN] }), false);
});

test('the box must cover everything the sheet allows and the point must obey every row', () => {
  const sheet = SHEETS[0][0];
  const c = gap(sheet).certificate;
  eq(proves(sheet, { ...c, box: { lo: [-1], hi: [2] } }), false);
  eq(proves(sheet, { ...c, box: { lo: [-2], hi: [1.5] } }), false);
  eq(proves('minimize x^4 + x^2 - 3*x\nx between -2 and 2\nx <= 0.5', c), false);
  eq(proves('minimize x^4 + x^2 - 3*x\nx between -2 and 2\nx^2 <= 0.25', c), false);
  eq(proves('minimize x^4 + x^2 - 3*x\nx between -2 and 2\n2*x = 2', c), false);
  eq(proves('minimize x^4 + x^2 - 3*x\nx between -2 and 2\nx <= 3 - x^2', c), true);
  eq(proves('minimize x^4 + x^2 - 3*x\nx between -2 and 2\n3 >= x + x^2', c), true);
  eq(proves('minimize x^4 + x^2 - 3*x\nx between -2 and 2\nx <= 1 - x^2', c), false);
  eq(proves('minimize x^4 + x^2 - 3*x\nx >= -2', { ...c, box: { lo: [-2], hi: [2] } }), false);
  eq(proves('minimize x^4 + x^2 - 3*x\nx <= 2', { ...c, box: { lo: [-2], hi: [2] } }), false);
  eq(proves(sheet, { ...c, box: { lo: [-3], hi: [3] } }), true);
  const narrow = 'minimize x^4 + x^2 - 3*x\nx between 1 and 2';
  const n = gap(narrow).certificate;
  eq(proves(narrow, { ...n, box: { lo: [-3], hi: [3] } }), false);
  eq(proves(narrow, { ...n, lower: n.lower - 3, box: { lo: [-3], hi: [3] } }), true);
  eq(proves('x^2 = 2\nx between 0 and 2', { ...c, lower: 0, upper: 0, xUpper: [0], box: { lo: [0], hi: [2] } }), false);
  eq(proves('whole x\nminimize x^4\nx between 0 and 5', { ...c, lower: 0, upper: 0, xUpper: [0], box: { lo: [0], hi: [5] } }), false);
});

test('a bound that needs more boxes than the checker allows is refused', () => {
  const sheet = 'minimize x^4 + x^2 - 3*x\nx between -2 and 2';
  const c = gap(sheet).certificate;
  let a = 0, b = 1;
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2;
    if (4 * m ** 3 + 2 * m - 3 < 0) a = m;
    else b = m;
  }
  const minimum = a ** 4 + a * a - 3 * a;
  eq(provesGapFloat(build(sheet), { ...c, lower: minimum - 1e-13 }, 20), false);
  eq(provesGapFloat(build(sheet), { ...c, lower: c.lower }, 20), false);
  eq(provesGapFloat(build(sheet), { ...c, lower: c.lower }, 400), true);
  eq(provesGapFloat(build(sheet), { ...c, lower: minimum - 1e-3 }, 60), true);
  eq(proves(sheet, { ...c, lower: minimum + 1e-6 }), false);
});

test('a bound that holds exactly is accepted, and an open side that cannot be bounded is refused', () => {
  eq(proves('minimize x\nx between 2 and 3', { kind: 'gap', lower: 2, upper: 2, xUpper: [2], box: { lo: [2], hi: [3] } }), true);
  eq(proves('minimize x\nx between 2 and 3', { kind: 'gap', lower: 2.0000001, upper: 2.0000001, xUpper: [2.0000001], box: { lo: [2], hi: [3] } }), false);
  eq(proves('minimize x\nx <= 5', { kind: 'gap', lower: -1, upper: 5, xUpper: [5], box: { lo: [-Infinity], hi: [5] } }), false);
  eq(proves('minimize x\nx <= 5', { kind: 'gap', lower: -1, upper: 5, xUpper: [5], box: { lo: [-1], hi: [5] } }), false);
  eq(proves('maximize x\nx <= 5', { kind: 'gap', lower: -5, upper: -5, xUpper: [5], box: { lo: [-Infinity], hi: [5] } }), true);
});

test('corners are tried, so a mixed corner of two unknowns closes the gap with almost no work, and an open box that cannot close gives nothing', () => {
  for (const units of [3, 4]) {
    const corner = findGap(build('minimize 0 - x + y\nx between 0 and 1\ny between 0 and 1'), new Budget(units));
    ok(corner && corner.settled && corner.x[0] === 1 && corner.x[1] === 0, String(units));
  }
  eq(gap('minimize exp(x) + exp(-x)'), null);
  eq(gap('minimize 0 + (x - 1)^2 + 100*(y - x^2)^2'), null);
});

test('the checker takes at most eight unknowns', () => {
  const names = ['a', 'b', 'c', 'd', 'f', 'g', 'h', 'k', 'm'];
  const sheet = k => 'minimize ' + names.slice(0, k).map(v => v + '^4').join(' + ') + '\n' + names.slice(0, k).map(v => v + ' between 0 and 1').join('\n');
  const cert = k => ({ kind: 'gap', lower: -1e-9, upper: 1e-9, xUpper: Array(k).fill(0), box: { lo: Array(k).fill(0), hi: Array(k).fill(1) } });
  eq(proves(sheet(8), cert(8)), true);
  eq(proves(sheet(9), cert(9)), false);
  eq(proves('x >= 0\nx <= 2', { ...cert(1), box: { lo: [0], hi: [2] } }), false);
});

test('doubtful goals give nothing and the checker agrees with the oracle on what the oracle can prove', () => {
  for (const doubtful of ['minimize sqrt(x)\nx between -1 and 4', 'minimize 1/x + x\nx between -1 and 2', 'minimize ln(x) + x\nx between -1 and 4', 'minimize sqrt(x)\nx between -4 and 1']) eq(gap(doubtful), null, doubtful);
  const r = rng(5150);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  let both = 0, neither = 0;
  for (let t = 0; t < 8; t++) {
    const c4 = int(1, 3), c3 = int(-2, 2), c2 = int(-4, 4), c1 = int(-5, 5);
    const dir = r() < 0.5 ? 'minimize' : 'maximize';
    const sheet = dir + ' ' + (dir === 'minimize' ? '0 + ' : '0 - ') + '(' + c4 + '*x^4 + (' + c3 + ')*x^3 + (' + c2 + ')*x^2 + (' + c1 + ')*x)\nx between -3 and 3';
    const found = gap(sheet);
    for (const shift of [-0.05, -0.2, 1e-3, 0.5]) {
      const cert = { ...found.certificate, lower: found.certificate.lower + shift };
      const own = proves(sheet, cert);
      const oracle = checkCertificate(bare(sheet), cert, { maxBoxes: 4000 });
      ok(!oracle.unsupported, oracle.reason);
      if (oracle.ok) { eq(own, true, sheet + ' ' + shift); both++; }
      if (shift > 0) { eq([own, oracle.ok], [false, false], sheet + ' ' + shift); neither++; }
    }
  }
  ok(both >= 8 && neither >= 8, both + ' ' + neither);
});

test('a point is polished inside the exact bounds, stays feasible and is never moved to a worse value', () => {
  const basin = 'minimize 0 + 0.01*x^2 - 1/(1 + 400*(x-3)^2)\nx between -5 and 5';
  const found = gap(basin);
  ok(Math.abs(refine(build(basin), found, [2.9994])[0] - 2.999925) < 1e-6);
  const capped = 'minimize 0 + 0.01*x^2 - 1/(1 + 400*(x-3)^2)\nx between -5 and 2.9999';
  const cap = gap(capped);
  eq(refine(build(capped), cap, [2.9995])[0], cap.inner.hi[0]);
  const floor = 'minimize 0 + 0.01*x^2 - 1/(1 + 400*(x+3)^2)\nx between -2.9999 and 5';
  const low = gap(floor);
  eq(refine(build(floor), low, [-2.9995])[0], low.inner.lo[0]);
  const top = 'maximize 0 - 0.01*x^2 + 1/(1 + 400*(x-3)^2)\nx between -5 and 5';
  ok(Math.abs(refine(build(top), gap(top), [2.9994])[0] - 2.999925) < 1e-6);
  const f = x => 0.01 * x * x - 1 / (1 + 400 * (x - 3) ** 2);
  ok(f(refine(build(basin), found, [-4])[0]) <= f(-4));
  const walled = 'minimize 0 + 0.01*x^2 - 1/(1 + 400*(x-3)^2)\nx between -5 and 5\nx <= 2.9';
  const wall = gap(walled);
  ok(refine(build(walled), wall, [2.5])[0] <= 2.9);
  const curved = 'minimize 0 + 0.01*x^2 - 1/(1 + 400*(x-3)^2)\nx between -5 and 5\nx^2 <= 8';
  const bent = gap(curved);
  ok(refine(build(curved), bent, [2.82])[0] <= Math.sqrt(8), String(refine(build(curved), bent, [2.82])));
});
