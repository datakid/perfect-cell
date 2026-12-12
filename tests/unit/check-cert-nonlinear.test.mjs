import { test, eq, ok } from '../lib/t.mjs';
import { checkCertificate } from '../oracle/check-cert.mjs';
import { Q } from '../../src/engine/num/rational.js';
import { Budget } from '../../src/engine/budget.js';
import { solveQP } from '../../src/engine/solvers/qp.js';

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const reason = r => (r.ok ? 'ok' : (r.unsupported ? 'unsupported: ' : '') + r.reason);
const PROJECT = 'minimize x^2 + y^2 - 2*x - 4*y\nx + y <= 2';
const projectCert = over => ({ kind: 'qp-kkt', x: ['1/2', '3/2'], lam: ['-1'], active: [0], H: [['2', '0'], ['0', '2']], psd: 'exact', ...over });

test('a projection onto a half plane is certified with multipliers in the linear programming sign convention', () => {
  eq(reason(checkCertificate(PROJECT, projectCert())), 'ok');
  eq(reason(checkCertificate(PROJECT, projectCert(), { names: ['X', 'Y'] })), 'ok');
  eq(reason(checkCertificate(PROJECT, projectCert(), { names: ['y', 'x'] })), 'unknown order differs: x,y');
});

test('equality rows take multipliers of either sign and maximising a concave goal is a convex minimisation', () => {
  const line = 'minimize x^2 + y^2\nx + y = 2';
  eq(reason(checkCertificate(line, { kind: 'qp-kkt', x: ['1', '1'], lam: ['2'], active: [], H: [['2', '0'], ['0', '2']], psd: 'exact' })), 'ok');
  eq(reason(checkCertificate(line, { kind: 'qp-kkt', x: ['1', '1'], lam: ['-2'], active: [], H: [['2', '0'], ['0', '2']], psd: 'exact' })), 'stationarity fails for x[0]');
  const concave = 'maximize 4*x - x^2\nx <= 1';
  eq(reason(checkCertificate(concave, { kind: 'qp-kkt', x: ['1'], lam: ['-2'], active: [0], H: [['2']], psd: 'exact' })), 'ok');
  eq(reason(checkCertificate('minimize x\nx >= 0', { kind: 'qp-kkt', x: ['0'], lam: ['1'], active: [0], H: [['0']], psd: 'exact' })), 'ok');
});

test('every way of getting a qp-kkt certificate wrong is refused with its reason', () => {
  const bad = over => reason(checkCertificate(PROJECT, projectCert(over)));
  eq(bad({ x: ['2', '1'] }), 'row 0 is violated');
  eq(bad({ x: ['0', '1'] }), 'lam[0] is not zero but row 0 is not tight');
  eq(bad({ lam: ['1'] }), 'lam[0] must not be positive for a <= row');
  eq(bad({ lam: ['-2'] }), 'stationarity fails for x[0]');
  eq(bad({ active: [] }), 'row 0 has a multiplier but is not listed as active');
  eq(bad({ active: [3] }), 'active must list row numbers');
  eq(reason(checkCertificate('minimize x^2\nx <= 5\nx >= -5', { kind: 'qp-kkt', x: ['0'], lam: ['0', '0'], active: [0], H: [['2']], psd: 'exact' })), 'row 0 is listed as active but is not tight');
  eq(bad({ active: 'x' }), 'active must list row numbers');
  eq(bad({ H: [['2', '0'], ['0', '3']] }), 'H differs from the sheet at (1, 1)');
  eq(bad({ H: [['2', '0']] }), 'H must be a matrix with 2 rows and columns');
  eq(bad({ psd: 'reduced' }), "psd must be 'exact'");
  eq(bad({ x: ['1/2'] }), 'x must have 2 entries');
  eq(bad({ lam: [] }), 'lam must have 1 entries');
  eq(reason(checkCertificate('minimize x + y\nx >= 0\ny >= 0', { kind: 'qp-kkt', x: ['0', '0'], lam: ['1', '1'], active: [0, 1], H: [['0', '0'], ['0', '0']], psd: 'exact' })), 'ok');
  eq(reason(checkCertificate('minimize x + y\nx >= 0\ny >= 0', { kind: 'qp-kkt', x: ['0', '0'], lam: ['1', '1'], active: [0], H: [['0', '0'], ['0', '0']], psd: 'exact' })), 'row 1 has a multiplier but is not listed as active');
  eq(reason(checkCertificate('minimize x*y', { kind: 'qp-kkt', x: ['0', '0'], lam: [], active: [], H: [['0', '1'], ['1', '0']], psd: 'exact' })), 'H is not positive semidefinite');
  eq(reason(checkCertificate('maximize x^2\nx <= 1\nx >= -1', { kind: 'qp-kkt', x: ['1'], lam: ['-2', '0'], active: [0], H: [['-2']], psd: 'exact' })), 'H is not positive semidefinite');
});

test('sheets that are not convex quadratic programs with linear rows are unsupported', () => {
  const unsupported = (sheet, extra = {}) => reason(checkCertificate(sheet, { kind: 'qp-kkt', x: ['0'], lam: [], active: [], H: [['0']], psd: 'exact', ...extra }));
  eq(unsupported('minimize x^3'), 'unsupported: the goal is not a polynomial of degree 2 or less');
  eq(unsupported('minimize x*x*x'), 'unsupported: the goal is not a polynomial of degree 2 or less');
  eq(unsupported('minimize x\nx^2 <= 4'), 'unsupported: bad node');
  eq(unsupported('minimize x\nx*x <= 4'), 'unsupported: product of two unknown expressions');
  eq(unsupported('minimize x\nwhole x'), 'unsupported: whole-number unknowns are not checked for a QP certificate');
  eq(unsupported('x >= 1'), 'unsupported: a QP certificate needs exactly one goal');
  eq(unsupported('minimize x\nmaximize x'), 'unsupported: a QP certificate needs exactly one goal');
  eq(unsupported('minimize 1/x'), 'unsupported: division by an unknown expression');
  eq(unsupported('minimize x^2.5'), 'unsupported: a power must be a whole number up to 12');
  eq(unsupported('minimize x^13'), 'unsupported: a power must be a whole number up to 12');
  eq(unsupported('minimize x^(2)'), 'unsupported: a power must be a whole number up to 12');
});

test('a constant and cross terms in the goal do not change the Hessian and gradient the checker derives', () => {
  const sheet = 'minimize 7 + x^2 + x*y + y^2 - x';
  eq(reason(checkCertificate(sheet, { kind: 'qp-kkt', x: ['1', '0'], lam: [], active: [], H: [['2', '1'], ['1', '2']], psd: 'exact' })), 'stationarity fails for x[0]');
  eq(reason(checkCertificate(sheet, { kind: 'qp-kkt', x: ['2/3', '-1/3'], lam: [], active: [], H: [['2', '1'], ['1', '2']], psd: 'exact' })), 'ok');
  eq(reason(checkCertificate(sheet, { kind: 'qp-kkt', x: ['2/3', '-1/3'], lam: [], active: [], H: [['2', '0'], ['0', '2']], psd: 'exact' })), 'H differs from the sheet at (0, 1)');
});

test('powers are read like ordinary algebra: minus binds looser, constants fold and defined names expand', () => {
  const cert = (sheet, x, lam, H, active = []) => reason(checkCertificate(sheet, { kind: 'qp-kkt', x, lam, active, H, psd: 'exact' }));
  eq(cert('minimize -x^2', ['0'], [], [['-2']]), 'H is not positive semidefinite');
  eq(cert('minimize 2^3*x^2 - 8*x', ['1/2'], [], [['16']]), 'ok');
  eq(cert('area = w * w\nminimize area - 4*w', ['2'], [], [['2']]), 'ok');
  eq(cert('minimize 0 + (x - 3)^2', ['3'], [], [['2']]), 'ok');
  eq(cert('minimize x^-1', ['1'], [], [['2']]).startsWith('unsupported'), true);
  eq(cert('minimize x^0 + x^2', ['0'], [], [['2']]), 'ok');
});

function randomQP(r) {
  const n = 1 + Math.floor(r() * 3);
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const B = Array.from({ length: n }, () => Array.from({ length: n }, () => int(-2, 2)));
  const H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => B.reduce((s, row) => s + row[i] * row[j], 0) + (i === j ? 1 : 0)));
  const g = Array.from({ length: n }, () => int(-6, 6));
  const rows = [];
  for (let k = int(0, 3); k > 0; k--) {
    const a = Array.from({ length: n }, () => int(-2, 2));
    if (a.every(v => v === 0)) a[int(0, n - 1)] = 1;
    rows.push({ a, op: ['<=', '>=', '='][int(0, 2)], b: int(-4, 4) });
  }
  return { n, H, g, rows, k0: int(-5, 5) };
}

function sheetOf({ n, H, g, rows, k0 }) {
  const x = i => 'x' + (i + 1);
  const terms = [];
  for (let i = 0; i < n; i++) {
    terms.push(g[i] + '*' + x(i));
    terms.push(H[i][i] + '/2*' + x(i) + '^2');
    for (let j = i + 1; j < n; j++) terms.push(H[i][j] + '*' + x(i) + '*' + x(j));
  }
  terms.push(String(k0));
  const lines = ['minimize ' + terms.join(' + ')];
  for (const r of rows) lines.push(r.a.map((v, i) => v + '*' + x(i)).join(' + ') + ' ' + r.op + ' ' + r.b);
  return lines.join('\n');
}

test('what the exact QP solver returns is accepted and every perturbation of it is refused', () => {
  const r = rng(20261211);
  let optimal = 0, active = 0, refusals = 0;
  for (let t = 0; t < 120; t++) {
    const p = randomQP(r);
    const q = { n: p.n, H: p.H.map(row => row.map(v => Q.from(v))), c: p.g.map(v => Q.from(v)), rows: p.rows.map(row => ({ a: row.a.map(v => Q.from(v)), op: row.op, b: Q.from(row.b) })) };
    const out = solveQP(q, new Budget(Infinity));
    if (out.status !== 'optimal') continue;
    optimal++;
    const sheet = sheetOf(p);
    const cert = { kind: 'qp-kkt', x: out.x.map(Q.toString), lam: out.y.map(Q.toString), active: out.active, H: p.H.map(row => row.map(String)), psd: 'exact' };
    eq(reason(checkCertificate(sheet, cert)), 'ok', sheet + '\n' + JSON.stringify(cert));
    if (out.y.some(v => !Q.isZero(v))) active++;
    const bump = (list, k) => list.map((v, i) => (i === k ? Q.toString(Q.add(Q.from(v.includes('/') ? v : v), Q.from(1))) : v));
    const k = Math.floor(r() * p.n);
    eq(checkCertificate(sheet, { ...cert, x: bump(cert.x, k) }).ok, false);
    refusals++;
    if (cert.lam.length) {
      const m = Math.floor(r() * cert.lam.length);
      eq(checkCertificate(sheet, { ...cert, lam: bump(cert.lam, m) }).ok, false);
      refusals++;
    }
    const wrongH = p.H.map(row => row.map(String));
    wrongH[0][0] = String(p.H[0][0] + 1);
    eq(checkCertificate(sheet, { ...cert, H: wrongH }).ok, false);
    refusals++;
  }
  ok(optimal >= 60, 'optimal problems: ' + optimal);
  ok(active >= 20, 'problems with a binding row: ' + active);
  ok(refusals >= 150, 'refusals: ' + refusals);
});


test('an enclosure is accepted only for boxes that contain exactly one root', () => {
  const sheet = 'x^2 = 2';
  const boxes = list => ({ kind: 'enclosure', boxes: list.map(([lo, hi]) => ({ lo: [lo], hi: [hi] })) });
  eq(reason(checkCertificate(sheet, boxes([[1.41421356, 1.41421357], [-1.41421357, -1.41421356]]))), 'ok');
  eq(reason(checkCertificate(sheet, boxes([[1.4, 1.5]]))), 'ok');
  eq(reason(checkCertificate(sheet, boxes([['7/5', '3/2']]))), 'ok');
  eq(reason(checkCertificate(sheet, boxes([[1.5, 1.6]]))), 'box 0 does not pass the Krawczyk test in x[0]');
  eq(reason(checkCertificate(sheet, boxes([[1, 2]]))), 'ok');
  eq(reason(checkCertificate(sheet, boxes([[1.6, 2]]))), 'box 0 does not pass the Krawczyk test in x[0]');
  eq(reason(checkCertificate(sheet, boxes([[0.1, 1]]))), 'box 0 does not pass the Krawczyk test in x[0]');
  eq(reason(checkCertificate(sheet, boxes([[-2, 2]]))), 'the Jacobian at the midpoint of box 0 is singular');
  eq(reason(checkCertificate(sheet, boxes([[1.41, 1.42], [1.414, 1.415]]))), 'boxes 0 and 1 overlap');
  eq(reason(checkCertificate(sheet, boxes([[1.41, 1.41]]))), 'box 0 has no interior');
  eq(reason(checkCertificate(sheet, { kind: 'enclosure', boxes: [] })), 'boxes must be a non-empty list');
  eq(reason(checkCertificate(sheet, { kind: 'enclosure', boxes: [{ lo: [1.4], hi: [] }] })), 'box 0 hi must have 1 entries');
});

function product(roots) {
  return roots.map(r => '(x - ' + r + ')').join(' * ') + ' = 0';
}

test('boxes around the roots of a product are accepted and boxes elsewhere or around two roots are refused', () => {
  const sheet = product([-3, 1, 4]);
  const around = (c, w) => ({ lo: [c - w], hi: [c + w] });
  eq(reason(checkCertificate(sheet, { kind: 'enclosure', boxes: [around(-3, 0.01), around(1, 0.01), around(4, 0.01)] })), 'ok');
  eq(reason(checkCertificate(sheet, { kind: 'enclosure', boxes: [around(-3, 0.5), around(1, 0.5), around(4, 0.5)] })), 'ok');
  for (const c of [-1, 2.5, 6, 0, -5]) eq(checkCertificate(sheet, { kind: 'enclosure', boxes: [around(c, 0.2)] }).ok, false, 'box at ' + c);
  eq(checkCertificate(sheet, { kind: 'enclosure', boxes: [{ lo: [0.5], hi: [4.5] }] }).ok, false);
  eq(checkCertificate(sheet, { kind: 'enclosure', boxes: [{ lo: [-4], hi: [5] }] }).ok, false);
  eq(checkCertificate('(x - 1)^2 = 0', { kind: 'enclosure', boxes: [around(1, 0.1)] }).ok, false);
});

test('two equations in two unknowns, with defined names, powers and a division', () => {
  const sheet = 'r = x^2 + y^2\nr = 4\nx*y = 1';
  const s = Math.sqrt(2 + Math.sqrt(3)), t = Math.sqrt(2 - Math.sqrt(3));
  const box = (a, b, w = 1e-6) => ({ lo: [a - w, b - w], hi: [a + w, b + w] });
  const roots = [[s, t], [t, s], [-s, -t], [-t, -s]];
  eq(reason(checkCertificate(sheet, { kind: 'enclosure', boxes: roots.map(([a, b]) => box(a, b)) })), 'ok');
  eq(checkCertificate(sheet, { kind: 'enclosure', boxes: [box(1, 1)] }).ok, false);
  eq(checkCertificate(sheet, { kind: 'enclosure', boxes: [box(s, s)] }).ok, false);
  const ratio = 'x / y = 2\nx + y = 3';
  eq(reason(checkCertificate(ratio, { kind: 'enclosure', boxes: [{ lo: [1.99, 0.99], hi: [2.01, 1.01] }] })), 'ok');
  eq(checkCertificate(ratio, { kind: 'enclosure', boxes: [{ lo: [1, -1], hi: [3, 1] }] }).ok, false);
  eq(reason(checkCertificate('x / y = 1\nx + y = 2', { kind: 'enclosure', boxes: [{ lo: [0.99, 0.99], hi: [1.01, 1.01] }] })), 'ok');
});

test('sheets that are not square systems of equations are unsupported for an enclosure', () => {
  const run = sheet => reason(checkCertificate(sheet, { kind: 'enclosure', boxes: [{ lo: [0], hi: [1] }] }));
  eq(run('x^2 <= 2'), 'unsupported: an enclosure is checked for equations only');
  eq(run('minimize x\nx^2 = 2'), 'unsupported: an enclosure is checked for equations, not for a goal');
  eq(run('x^2 + y = 2'), 'unsupported: an enclosure needs as many equations as unknowns');
  eq(run('x + y = 2\nx - y = 0\nx = 1'), 'unsupported: an enclosure needs as many equations as unknowns');
  eq(run('whole x\nx^2 = 2'), 'unsupported: whole-number unknowns are not checked for an enclosure');
});

test('a gap certificate is accepted when the point gives the upper value and the box proves the lower one', () => {
  const bowl = 'minimize 3 + (x - 1)^2 + (y + 2)^2';
  const box = { lo: [-3, -3], hi: [3, 3] };
  const gap = over => reason(checkCertificate(bowl, { kind: 'gap', lower: 2.999, upper: 3, xUpper: [1, -2], box, ...over }));
  eq(gap(), 'ok');
  eq(gap({ lower: 3.5, upper: 4 }), 'the goal is below lower at a point of the box');
  eq(gap({ lower: 2, upper: 2.5 }), 'the value at xUpper is above upper');
  eq(gap({ lower: 3.1, upper: 3 }), 'lower is above upper');
  eq(gap({ xUpper: [5, 0] }), 'xUpper is outside the box');
  eq(gap({ xUpper: [1] }), 'xUpper must have 2 entries');
  eq(gap({ box: { lo: [3, -3], hi: [-3, 3] } }), 'the box is empty');
  eq(gap({ lower: 'a' }), 'lower must be a finite number');
  eq(gap({ upper: Infinity }), 'upper must be a finite number');
  eq(gap({ box: { lo: [-3], hi: [3] } }), 'box.lo must have 2 entries');
  eq(reason(checkCertificate('maximize 5 - (x - 1)^2', { kind: 'gap', lower: -5.001, upper: -5, xUpper: [1], box: { lo: [-4], hi: [4] } })), 'ok');
  eq(reason(checkCertificate('maximize 5 - (x - 1)^2', { kind: 'gap', lower: 4.999, upper: 5, xUpper: [1], box: { lo: [-4], hi: [4] } })), 'the goal is below lower at a point of the box');
});

test('a non-convex goal needs the box to be split, and the budget limits how far the checker goes', () => {
  const quartic = 'minimize x^4 - 3*x^2 + x';
  const box = { lo: [-3], hi: [3] };
  eq(reason(checkCertificate(quartic, { kind: 'gap', lower: -3.52, upper: -3.5, xUpper: [-1.3], box })), 'ok');
  eq(reason(checkCertificate(quartic, { kind: 'gap', lower: -3.5141, upper: -3.5139, xUpper: [-1.3009], box })), 'ok');
  eq(reason(checkCertificate(quartic, { kind: 'gap', lower: -3.5139, upper: -3.5, xUpper: [-1.3009], box })), 'the goal is below lower at a point of the box');
  eq(reason(checkCertificate(quartic, { kind: 'gap', lower: -3.5141, upper: -3.5139, xUpper: [-1.3009], box }, { maxBoxes: 5 })), 'lower is not proven within 5 boxes');
  const pole = over => checkCertificate('minimize 1/x', { kind: 'gap', lower: -1000, upper: 1, xUpper: [1], box: { lo: [-1], hi: [1] }, ...over });
  eq(pole().ok, false);
  eq(pole({ box: { lo: [1], hi: [2] }, lower: 0.49, upper: 1 }).ok, true);
  eq(pole({ box: { lo: [1], hi: [2] }, lower: 0.51, upper: 1 }).ok, false);
  eq(pole({ box: { lo: [-2], hi: [-1] }, xUpper: [-1], lower: -1.01, upper: -1 }).ok, true);
  eq(pole({ box: { lo: [-2], hi: [-1] }, xUpper: [-1], lower: -0.99, upper: -1 }).ok, false);
});

test('sheets with rows, several goals or whole numbers are unsupported for a gap certificate', () => {
  const run = sheet => reason(checkCertificate(sheet, { kind: 'gap', lower: 0, upper: 1, xUpper: [0], box: { lo: [-1], hi: [1] } }));
  eq(run('minimize x^2\nx >= 0'), 'unsupported: a gap certificate is checked for a goal over a box, without other rows');
  eq(run('x^2 = 1'), 'unsupported: a gap certificate needs exactly one goal');
  eq(run('minimize x\nmaximize x'), 'unsupported: a gap certificate needs exactly one goal');
  eq(run('minimize x\nwhole x'), 'unsupported: whole-number unknowns are not checked for a gap certificate');
});

test('no lower bound above a sampled value is ever accepted and easy bounds below the minimum are', () => {
  const r = rng(77);
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  let accepted = 0, refused = 0;
  for (let t = 0; t < 60; t++) {
    const a = int(-3, 3), b = int(-4, 4), c = int(-3, 3), d = int(1, 3);
    const sheet = 'minimize ' + d + '*x^4 + ' + a + '*x^3 + ' + c + '*x^2 + ' + b + '*x';
    const f = x => d * x ** 4 + a * x ** 3 + c * x ** 2 + b * x;
    let lo = Infinity, at = 0;
    for (let i = -300; i <= 300; i++) {
      const x = i / 100;
      if (f(x) < lo) {
        lo = f(x);
        at = x;
      }
    }
    const box = { lo: [-3], hi: [3] };
    const claim = (lower, upper) => checkCertificate(sheet, { kind: 'gap', lower, upper, xUpper: [at], box });
    eq(claim(lo + 0.01, lo + 0.02).ok, false, sheet + ' above the sampled minimum');
    refused++;
    const low = claim(lo - 0.5, lo + 0.001);
    if (low.ok) accepted++;
    else ok(/not proven|below lower/.test(low.reason), sheet + ': ' + low.reason);
  }
  ok(accepted >= 40, 'accepted easy bounds: ' + accepted);
  ok(refused === 60);
});
