import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { provesEnclosureFloat } from '../../src/engine/audit/floatproof.js';
import { certify } from '../../src/engine/audit/certify.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { rootProblem, findRoots } from '../../src/engine/solvers/roots-sheet.js';
import { checkCertificate } from '../oracle/check-cert.mjs';
import { rng } from '../lib/random-qp.mjs';

const roots = sheet => findRoots(build(sheet), new Budget(Infinity));
const trustOf = (sheet, found, x = found.roots[0]) => certify(build(sheet), { status: 'solved', x, resid: 0 }, found.certificate, { sheetClass: 'nonlinear' });
const rounded = list => list.map(r => r.map(v => +v.toFixed(6)));

test('the box comes from single-unknown bounds, rounded inward, and nothing else is accepted', () => {
  const p = rootProblem(build('x^2 = 0.5\nx between 0.3 and 0.7'));
  ok(Q.cmp(Q.fromDouble(p.lo[0]), Q.fromDecimal('0.3')) >= 0 && p.lo[0] - 0.3 < 1e-15, String(p.lo[0]));
  ok(Q.cmp(Q.fromDouble(p.hi[0]), Q.fromDecimal('0.7')) <= 0 && 0.7 - p.hi[0] < 1e-15, String(p.hi[0]));
  const two = rootProblem(build('x + y = 3\nx*y = 2\nx between 0 and 5\ny >= -1\ny <= 4\n2*y <= 9'));
  eq([two.n, two.lo, two.hi], [2, [0, -1], [5, 4]]);
  const swapped = rootProblem(build('x^2 = 4\n-x >= -3\nx >= 1'));
  eq([swapped.lo, swapped.hi], [[1], [3]]);
  for (const sheet of ['x^2 = 2', 'x^2 = 2\nx >= 0', 'x^2 = 2\nx between 2 and 1', 'x^2 + y = 2\nx between 0 and 2', 'minimize x\nx^2 = 2\nx between 0 and 2', 'whole x\nx^2 = 4\nx between 0 and 5', 'x^2 = 2\nx between 0 and 2\nx + y <= 1', 'x^2 = 2\nx between 0 and pi', 'x + y = 1\nx - y = 0\nx + 2*y = 3\nx between 0 and 1\ny between 0 and 1', 'x^2 = 2\nx between 0 and 2\nx^2 <= 3', 'x + y = 3\nx - y = 1\nx between 0 and 5\ny between 0 and 5\nx + y <= 4', '', 'x^2 = 2\nx between 0.1 and 2\n$$$']) {
    eq(rootProblem(build(sheet)), null, sheet);
  }
  const seven = Array.from({ length: 7 }, (_, i) => 'v' + i);
  eq(rootProblem(build(seven.map(v => v + '^2 = 1').join('\n') + '\n' + seven.map(v => v + ' between 0 and 2').join('\n'))), null);
  const six = seven.slice(0, 6);
  eq(rootProblem(build(six.map(v => v + '^2 = 1').join('\n') + '\n' + six.map(v => v + ' between 0 and 2').join('\n'))).n, 6);
});

test('every root in the box is found, including roots at the middle of the box that plain halving would miss', () => {
  const one = roots('x^2 = 2\nx between 0.1 and 2');
  eq([one.coverage, rounded(one.roots)], ['complete', [[1.414214]]]);
  const cubic = roots('x^3 - 6*x^2 + 11*x - 6 = 0\nx between 0 and 4');
  eq([cubic.coverage, rounded(cubic.roots)], ['complete', [[1], [2], [3]]]);
  const middle = roots('x^2 = 4\nx between 0 and 4');
  eq([middle.coverage, rounded(middle.roots)], ['complete', [[2]]]);
  const narrow = roots('x^2 = 4\nx between 1.5 and 2.5');
  eq([narrow.coverage, rounded(narrow.roots)], ['complete', [[2]]]);
  const tight3 = roots('(x - 1.8) * (x - 2) * (x - 2.2) = 0\nx between 1.5 and 2.5');
  eq([tight3.coverage, rounded(tight3.roots)], ['complete', [[1.8], [2], [2.2]]]);
  const ring = roots('x^2 + y^2 = 4\nx*y = 1\nx between -3 and 3\ny between -3 and 3');
  eq([ring.coverage, ring.roots.length], ['complete', 4]);
  const none = roots('x^2 = -1\nx between -2 and 2');
  eq([none.coverage, none.roots, none.certificate], ['complete', [], null]);
  const edge = roots('x^2 = 4\nx between 2 and 3');
  eq([edge.roots, edge.certificate], [[], null]);
  const tight = one.certificate.boxes[0];
  ok(tight.hi[0] > tight.lo[0] && tight.hi[0] - tight.lo[0] < 1e-7, String(tight.hi[0] - tight.lo[0]));
  eq(one.limit, false);
});

test('the boxes are accepted by certify as an enclosure and by the oracle, and wrong boxes are not', () => {
  for (const sheet of ['x^2 = 2\nx between 0.1 and 2', 'x^3 - 6*x^2 + 11*x - 6 = 0\nx between 0 and 4', 'x^2 + y^2 = 4\nx*y = 1\nx between -3 and 3\ny between -3 and 3', 'x/y = 2\nx + y = 3\nx between 0 and 5\ny between 0.5 and 4']) {
    const found = roots(sheet);
    ok(found.roots.length >= 1, sheet);
    for (const r of found.roots) eq(trustOf(sheet, found, r), 'enclosed', sheet);
    const bare = sheet.split('\n').filter(l => !/between/.test(l)).join('\n');
    eq(checkCertificate(bare, found.certificate).ok, true, sheet);
    const moved = { ...found.certificate, boxes: found.certificate.boxes.map(b => ({ lo: b.lo.map(v => v + 0.5), hi: b.hi.map(v => v + 0.5) })) };
    eq(trustOf(sheet, { ...found, certificate: moved }) === 'enclosed', false, sheet);
  }
  const near = roots('x^2 = 4\nx between 1.9999999999 and 3');
  ok(near.certificate.boxes[0].lo[0] >= 1.9999999999, String(near.certificate.boxes[0].lo[0]));
  eq(trustOf('x^2 = 4\nx between 1.9999999999 and 3', near), 'enclosed');
  const above = roots('x^2 = 4\nx between 1 and 2.0000000001');
  ok(above.certificate.boxes[0].hi[0] <= 2.0000000001, String(above.certificate.boxes[0].hi[0]));
  eq(trustOf('x^2 = 4\nx between 1 and 2.0000000001', above), 'enclosed');
  const other = roots('x^2 = 2\nx between 0.1 and 2');
  eq(trustOf('x^2 = 3\nx between 0.1 and 2', other) === 'enclosed', false);
});

test('a function the exact checker cannot read is proven with float intervals, and a budget that runs out reports an incomplete search', () => {
  const found = roots('exp(x) = 3\nx between 0 and 3');
  eq(rounded(found.roots), [[1.098612]]);
  eq(trustOf('exp(x) = 3\nx between 0 and 3', found), 'enclosed');
  const poor = findRoots(build('x^3 - 6*x^2 + 11*x - 6 = 0\nx between 0 and 4'), new Budget(60));
  eq([poor.coverage, poor.limit], ['incomplete', true]);
});

test('solve reports a bounded root system as enclosed, keeps its numeric answer and leaves unbounded sheets alone', () => {
  const check = (sheet, trust, x) => {
    const r = solve(build(sheet));
    eq([r.status, r.trust], ['solved', trust], sheet);
    if (x) ok(x.every((v, j) => Math.abs(r.x[j] - v) < 1e-6), sheet + ' ' + Array.from(r.x));
  };
  check('x^2 = 2\nx between 0.1 and 2', 'enclosed', [Math.SQRT2]);
  check('x^3 - 6*x^2 + 11*x - 6 = 0\nx between 0 and 4', 'enclosed');
  check('x^2 + y^2 = 4\nx*y = 1\nx between -3 and 3\ny between -3 and 3', 'enclosed');
  check('x^2 = 2', 'verified', [Math.SQRT2]);
  check('exp(x) = 3\nx between 0 and 3', 'enclosed');
  check('x + y = 3\nx - y = 1', 'exact', [2, 1]);
  check('x + y = 3\nx - y = 1\nx between 0 and 4\ny between 0 and 4', 'exact', [2, 1]);
});

test('random cubics with three whole roots: all three are found, enclosed and the boxes are disjoint', () => {
  const r = rng(8086);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  for (let t = 0; t < 40; t++) {
    const set = new Set();
    while (set.size < 3) set.add(int(-4, 4));
    const list = [...set].sort((a, b) => a - b);
    const sheet = list.map(v => '(x - ' + v + ')').join(' * ') + ' = 0\nx between -5 and 5';
    const found = roots(sheet);
    eq([found.coverage, found.roots.map(v => Math.round(v[0]))], ['complete', list], sheet);
    eq(trustOf(sheet, found, found.roots[1]), 'enclosed', sheet);
    for (const v of found.roots) ok(Math.abs(v[0] - Math.round(v[0])) < 1e-6, sheet);
  }
});

test('equations with sin, cos and exp are enclosed with float intervals, with the assumption note, and wrong boxes are refused', () => {
  for (const [sheet, x] of [['x = cos(x)\nx between 0 and 1', 0.739085], ['cos(x) = x\nx between 0 and 1', 0.739085], ['sin(x) = 0\nx between 1 and 4', Math.PI], ['exp(x) = 3*x\nx between 0 and 3', 0.619061]]) {
    const r = solve(build(sheet));
    eq([r.status, r.trust], ['solved', 'enclosed'], sheet);
    ok(Math.abs(r.x[0] - x) < 1e-5, sheet);
    eq(r.notes.some(n => n.code === 'N_ENCLOSED_ASSUMPTION'), true, sheet);
  }
  eq(solve(build('x^3 - 6*x^2 + 11*x - 6 = 0\nx between 0 and 4')).notes.some(n => n.code === 'N_ENCLOSED_ASSUMPTION'), false);
  const both = solve(build('exp(x) = 3*x\nx between 0 and 3'));
  const M = build('exp(x) = 3*x\nx between 0 and 3');
  const found = findRoots(M, new Budget(Infinity));
  eq(found.roots.length, 2);
  const c = found.certificate;
  const trust = cert => certify(M, { status: 'solved', x: found.roots[0], resid: 0 }, cert, { sheetClass: 'nonlinear' });
  eq(trust(c), 'enclosed');
  const [a, b] = c.boxes;
  eq(trust({ ...c, boxes: [{ lo: [0.3], hi: [1.6] }, b] }) === 'enclosed', false);
  eq(trust({ ...c, boxes: [{ lo: [0.3], hi: [0.9] }, b] }), 'enclosed');
  eq(trust({ ...c, boxes: [a] }), 'enclosed');
  eq(trust({ ...c, boxes: [a, a] }) === 'enclosed', false);
  eq(trust({ ...c, boxes: [{ lo: [a.lo[0] + 0.01], hi: [a.hi[0] + 0.01] }] }) === 'enclosed', false);
  eq(trust({ ...c, boxes: [{ lo: [a.lo[0], 0], hi: [a.hi[0], 1] }] }) === 'enclosed', false);
  eq(trust({ ...c, boxes: [] }) === 'enclosed', false);
  eq(trust({ ...c, boxes: [{ lo: ['0.6'], hi: ['0.7'] }] }) === 'enclosed', false);
  eq(both.gap, null);
  const flat = findRoots(build('x^2 - 2*x + 1 = 0\nx between 0 and 3'), new Budget(Infinity));
  eq(flat.certificate, null);
});

test('the float enclosure check refuses what is not one simple root per box, with the same sheet shapes', () => {
  const proves = (sheet, boxes) => provesEnclosureFloat(build(sheet), { kind: 'enclosure', boxes });
  const around = (c, w) => ({ lo: [c - w], hi: [c + w] });
  const cosine = 'x = cos(x)\nx between 0 and 1';
  eq(proves(cosine, [around(0.7390851332, 1e-6)]), true);
  eq(proves(cosine, [around(0.7390851332, 0.2)]), true);
  eq(proves(cosine, [around(0.4, 0.05)]), false);
  eq(proves(cosine, [{ lo: [0.1], hi: [0.2] }]), false);
  eq(proves(cosine, []), false);
  eq(proves(cosine + '\nx = 0.7390851332', [around(0.7390851332, 1e-6)]), false);
  eq(proves('x + y = 3', [{ lo: [1.9, 0.9], hi: [2.1, 1.1] }]), false);
  eq(proves(cosine, [around(0.7390851332, 1e-6), around(0.9, 0.01)]), false);
  eq(proves(cosine, [{ lo: [0.7], hi: [0.7] }]), false);
  eq(proves(cosine, [{ lo: [0.7], hi: ['0.8'] }]), false);
  eq(proves(cosine, [{ lo: [0.7, 0], hi: [0.8, 1] }]), false);
  eq(proves(cosine + '\nx <= 0.7', [around(0.7390851332, 1e-6)]), false);
  eq(proves(cosine + '\nx <= 0.8', [around(0.7390851332, 1e-6)]), true);
  eq(proves(cosine + '\nx = 0.7', [around(0.7390851332, 1e-6)]), false);
  eq(proves('x*y = 1', [{ lo: [0.9, 0.9], hi: [1.1, 1.1] }]), false);
  eq(proves('minimize x\nx = cos(x)', [around(0.7390851332, 1e-6)]), false);
  eq(proves('x^2 = 0\nx between -1 and 1', [{ lo: [-1], hi: [1] }]), false);
  eq(proves('sin(x) = 0\nx between 1 and 4', [{ lo: [3], hi: [3.3] }]), true);
  eq(proves('sin(x) = 0\nx between 1 and 210', Array.from({ length: 66 }, (_, k) => around((k + 1) * Math.PI, 1e-3))), false);
  eq(proves('sin(x) = 0\nx between 1 and 210', Array.from({ length: 60 }, (_, k) => around((k + 1) * Math.PI, 1e-3))), true);
  eq(proves('sin(x) = 0\nx between 1 and 8', [{ lo: [Math.PI - 0.1], hi: [Math.PI + 0.1] }, { lo: [Math.PI], hi: [2 * Math.PI + 0.1] }]), false);
  eq(proves('x + y = 3\nx - y = 1', [{ lo: [1.9, 0.9], hi: [2.1, 1.1] }]), true);
  eq(proves('x + y = 3\n2*x + 2*y = 6', [{ lo: [1.9, 0.9], hi: [2.1, 1.1] }]), false);
  eq(proves('x*y = 1\nx + y = 2.5', [{ lo: [1.5, 0.2], hi: [2.5, 0.8] }, { lo: [0.2, 1.5], hi: [0.8, 2.5] }]), true);
  eq(proves('x*y = 1\nx + y = 2.5', [{ lo: [1.5, 0.2], hi: [2.5, 0.8] }, { lo: [1.0, 0.2], hi: [2.0, 0.8] }]), false);
});

test('a box the float check accepts holds exactly one simple root, on random cubics and sines', () => {
  const r = rng(808);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const count = (f, lo, hi) => {
    let changes = 0, prev = Math.sign(f(lo));
    for (let i = 1; i <= 4000; i++) {
      const cur = Math.sign(f(lo + (hi - lo) * i / 4000));
      if (cur !== 0 && prev !== 0 && cur !== prev) changes++;
      if (cur !== 0) prev = cur;
    }
    return changes;
  };
  let accepted = 0, refused = 0;
  for (let t = 0; t < 40; t++) {
    const [a, b, c] = [int(-4, 4), int(-6, 6), int(-6, 6)];
    const kind = t % 2;
    const sheet = kind ? 'sin(' + (1 + int(0, 3)) + '*x) = ' + (int(-8, 8) / 10) + '\nx between -3 and 3' : 'x^3 + (' + a + ')*x^2 + (' + b + ')*x + (' + c + ') = 0\nx between -4 and 4';
    const M = build(sheet);
    const f = kind ? x => Math.sin(Number(sheet.match(/sin\((\d)/)[1]) * x) - Number(sheet.match(/= (-?[\d.]+)/)[1]) : x => x ** 3 + a * x * x + b * x + c;
    for (let k = 0; k < 12; k++) {
      const lo = (int(-30, 30)) / 10;
      const hi = lo + int(1, 20) / 10;
      const ok2 = provesEnclosureFloat(M, { kind: 'enclosure', boxes: [{ lo: [lo], hi: [hi] }] });
      const roots = count(f, lo, hi);
      if (ok2) { eq(roots, 1, sheet + ' [' + lo + ',' + hi + ']'); accepted++; } else refused++;
    }
  }
  ok(accepted >= 12 && refused >= 12, accepted + ' ' + refused);
});
