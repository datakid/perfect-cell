import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { certify } from '../../src/engine/audit/certify.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { solveQP } from '../../src/engine/solvers/qp.js';
import { checkCertificate } from '../oracle/check-cert.mjs';
import { rng, randomQP, sheetOf } from '../lib/random-qp.mjs';

const CTX = { sheetClass: 'quadratic', completeSearch: true, convex: true };

function trust(sheet, R, cert) {
  const M = build(sheet);
  if (M.err >= 0) throw new Error('sheet does not build: ' + sheet);
  return certify(M, { ...R }, cert, CTX);
}

const optimal = x => ({ status: 'optimal', x, resid: 0 });
const bump = list => list.map((v, i) => (i === 0 ? Q.toString(Q.add(Q.from(v), Q.from(1))) : v));

test('a QP certificate from the exact solver reaches exact trust and agrees with the oracle, and so does every perturbation', () => {
  const r = rng(424242);
  let exact = 0, refused = 0;
  for (let t = 0; t < 120; t++) {
    const p = randomQP(r);
    const q = { n: p.n, H: p.H.map(row => row.map(v => Q.from(v))), c: p.g.map(v => Q.from(v)), rows: p.rows.map(row => ({ a: row.a.map(v => Q.from(v)), op: row.op, b: Q.from(row.b) })) };
    const out = solveQP(q, new Budget(Infinity));
    if (out.status !== 'optimal') continue;
    const sheet = sheetOf(p);
    const cert = { kind: 'qp-kkt', x: out.x.map(Q.toString), lam: out.y.map(Q.toString), active: out.active, H: p.H.map(row => row.map(String)), psd: 'exact' };
    const variants = [cert, { ...cert, x: bump(cert.x) }, { ...cert, H: p.H.map((row, i) => row.map((v, j) => String(i === 0 && j === 0 ? v + 1 : v))) }];
    if (cert.lam.length) variants.push({ ...cert, lam: bump(cert.lam) }, { ...cert, active: [] });
    if (cert.active.length) variants.push({ ...cert, active: [...cert.active, 99] });
    variants.push({ ...cert, psd: 'reduced' });
    for (const v of variants) {
      const R = optimal(v.x.map(s => Q.toNumber(Q.from(s))));
      const accepted = trust(sheet, R, v) === 'exact';
      eq(accepted, checkCertificate(sheet, v).ok, sheet + '\n' + JSON.stringify(v));
      if (accepted) exact++;
      else refused++;
    }
  }
  ok(exact >= 60, 'exact: ' + exact);
  ok(refused >= 150, 'refused: ' + refused);
});

test('random quadratic goals with no rows: the checks for a stationary point and for positive semidefiniteness agree with the oracle', () => {
  const r = rng(99);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  let yes = 0, no = 0, indefinite = 0;
  for (let t = 0; t < 700; t++) {
    const a = int(-3, 3), b = int(-3, 3), c = int(-3, 3), g1 = int(-4, 4), g2 = int(-4, 4);
    const sheet = 'minimize ' + a + '*x^2 + ' + b + '*x*y + ' + c + '*y^2 + ' + g1 + '*x + ' + g2 + '*y';
    const H = [[2 * a, b], [b, 2 * c]];
    const det = H[0][0] * H[1][1] - H[0][1] * H[1][0];
    const point = det !== 0 && r() < 0.8 ? [Q.div(Q.from(-g1 * H[1][1] + g2 * H[0][1]), Q.from(det)), Q.div(Q.from(g1 * H[1][0] - g2 * H[0][0]), Q.from(det))] : [Q.from(int(-2, 2)), Q.from(int(-2, 2))];
    const cert = { kind: 'qp-kkt', x: point.map(Q.toString), lam: [], active: [], H: H.map(row => row.map(String)), psd: 'exact' };
    const accepted = trust(sheet, optimal(point.map(Q.toNumber)), cert) === 'exact';
    eq(accepted, checkCertificate(sheet, cert).ok, sheet + ' ' + JSON.stringify(cert.x));
    if (accepted) yes++;
    else no++;
    if (det < 0 || a < 0 || c < 0) indefinite++;
  }
  ok(yes >= 60 && no >= 60 && indefinite >= 100, [yes, no, indefinite].join(' '));
});

test('malformed or unsuitable qp-kkt certificates are refused and never thrown on', () => {
  const sheet = 'minimize x^2 + y^2 - 2*x - 4*y\nx + y <= 2';
  const good = { kind: 'qp-kkt', x: ['1/2', '3/2'], lam: ['-1'], active: [0], H: [['2', '0'], ['0', '2']], psd: 'exact' };
  const R = optimal([0.5, 1.5]);
  eq(trust(sheet, R, good), 'exact');
  const refused = cert => eq(trust(sheet, R, cert) === 'exact', false, JSON.stringify(cert));
  refused({ ...good, lam: ['1'] });
  refused({ ...good, lam: ['-1', '0'] });
  refused({ ...good, x: ['1/2'] });
  refused({ ...good, x: ['0.5', '1.5'] });
  refused({ ...good, x: [0.5, 1.5] });
  refused({ ...good, active: 'x' });
  refused({ ...good, active: [0.5] });
  refused({ ...good, H: [['2', '0']] });
  refused({ ...good, H: 'nope' });
  refused({ ...good, psd: 'yes' });
  refused({ ...good, psd: undefined });
  refused({ kind: 'qp-kkt' });
  refused({ ...good, x: ['1/0', '1'] });
  eq(trust(sheet, optimal([0, 0]), good) === 'exact', false);
  eq(trust(sheet, { status: 'solved', x: [0.5, 1.5], resid: 0 }, good) === 'exact', false);
  const slack = 'minimize x^2\nx <= 5\nx >= -5';
  eq(trust(slack, optimal([0]), { kind: 'qp-kkt', x: ['0'], lam: ['0', '0'], active: [], H: [['2']], psd: 'exact' }), 'exact');
  eq(trust(slack, optimal([0]), { kind: 'qp-kkt', x: ['0'], lam: ['0', '0'], active: [0], H: [['2']], psd: 'exact' }) === 'exact', false);
  eq(trust(slack, optimal([0]), { kind: 'qp-kkt', x: ['0'], lam: ['-1', '0'], active: [0], H: [['2']], psd: 'exact' }) === 'exact', false);
  const notQuadratic = 'minimize x^3 + x\nx >= 0';
  eq(trust(notQuadratic, optimal([0]), { kind: 'qp-kkt', x: ['0'], lam: ['2'], active: [0], H: [['0']], psd: 'exact' }) === 'exact', false);
  eq(trust(notQuadratic, optimal([0]), { kind: 'qp-kkt', x: ['0'], lam: ['-1'], active: [0], H: [['0']], psd: 'exact' }) === 'exact', false);
  const nonlinearRow = 'minimize x\nx^2 >= 1';
  eq(trust(nonlinearRow, optimal([1]), { kind: 'qp-kkt', x: ['1'], lam: ['0'], active: [], H: [['0']], psd: 'exact' }) === 'exact', false);
  eq(trust('minimize x^2\nwhole x\nx >= 1', optimal([1]), { kind: 'qp-kkt', x: ['1'], lam: ['-2'], active: [0], H: [['2']], psd: 'exact' }) === 'exact', false);
  eq(trust('maximize x^2\nx <= 1\nx >= -1', optimal([1]), { kind: 'qp-kkt', x: ['1'], lam: ['-2', '0'], active: [0], H: [['-2']], psd: 'exact' }) === 'exact', false);
});

test('maximising a concave goal, equality rows, defined names and percentages are read like the oracle reads them', () => {
  const cases = [
    ['maximize 4*x - x^2\nx <= 1', optimal([1]), { kind: 'qp-kkt', x: ['1'], lam: ['-2'], active: [0], H: [['2']], psd: 'exact' }],
    ['minimize x^2 + y^2\nx + y = 2', optimal([1, 1]), { kind: 'qp-kkt', x: ['1', '1'], lam: ['2'], active: [], H: [['2', '0'], ['0', '2']], psd: 'exact' }],
    ['area = w * w\nminimize area - 4*w', optimal([2]), { kind: 'qp-kkt', x: ['2'], lam: [], active: [], H: [['2']], psd: 'exact' }],
    ['minimize 50% * x^2 - x', optimal([1]), { kind: 'qp-kkt', x: ['1'], lam: [], active: [], H: [['1']], psd: 'exact' }]
  ];
  for (const [sheet, R, cert] of cases) {
    eq(trust(sheet, R, cert), 'exact', sheet);
  }
  eq(checkCertificate('minimize 0.5 * x^2 - x', { kind: 'qp-kkt', x: ['1'], lam: [], active: [], H: [['1']], psd: 'exact' }).ok, true);
});

const boxAround = (c, w) => ({ lo: c.map(v => v - w), hi: c.map(v => v + w) });

function enclosureTrust(sheet, boxes, x) {
  return trust(sheet, { status: 'solved', x, resid: 0 }, { kind: 'enclosure', boxes });
}

test('an enclosure of a root reaches enclosed trust only for a box that holds exactly one root', () => {
  const sheet = 'x^2 = 2';
  eq(enclosureTrust(sheet, [{ lo: [1.4142135], hi: [1.4142136] }], [1.4142135623730951]), 'enclosed');
  eq(enclosureTrust(sheet, [{ lo: [1.4], hi: [1.5] }], [1.4142135623730951]), 'enclosed');
  eq(enclosureTrust(sheet, [{ lo: ['7/5'], hi: ['3/2'] }], [1.4142135623730951]), 'enclosed');
  eq(enclosureTrust(sheet, [{ lo: [1.4142135], hi: [1.4142136] }, { lo: [-1.4142136], hi: [-1.4142135] }], [-1.4142135623730951]), 'enclosed');
  for (const [lo, hi] of [[1.5, 1.6], [0.1, 1], [-2, 2], [1.4142, 1.4142], [1.5, 1.4]]) eq(enclosureTrust(sheet, [{ lo: [lo], hi: [hi] }], [(lo + hi) / 2]) === 'enclosed', false, lo + ' ' + hi);
  eq(enclosureTrust(sheet, [{ lo: [1.4], hi: [1.5] }], [1.6]) === 'enclosed', false);
  eq(enclosureTrust(sheet, [{ lo: [1.4], hi: [1.5] }, { lo: [1.41], hi: [1.45] }], [1.4142135623730951]) === 'enclosed', false);
  eq(enclosureTrust(sheet, [], [1.41]) === 'enclosed', false);
  eq(enclosureTrust(sheet, [{ lo: [1.4], hi: [] }], [1.41]) === 'enclosed', false);
  eq(enclosureTrust(sheet, [{ lo: ['x'], hi: ['2'] }], [1.41]) === 'enclosed', false);
  eq(enclosureTrust(sheet, Array.from({ length: 65 }, (_, i) => ({ lo: [i + 10], hi: [i + 10.5] })), [10.2]) === 'enclosed', false);
});

test('boxes in the bounds of the sheet are accepted and boxes that leave a bound or a row are not', () => {
  const sheet = 'x^2 = 2\nx between 0.1 and 2';
  const R = [1.4142135623730951];
  eq(enclosureTrust(sheet, [{ lo: [1.4142135], hi: [1.4142136] }], R), 'enclosed');
  eq(enclosureTrust(sheet, [{ lo: [1.3], hi: [2] }], R), 'enclosed');
  eq(enclosureTrust(sheet, [{ lo: [1.3], hi: [2.5] }], R) === 'enclosed', false);
  eq(enclosureTrust('x^2 = 2\nx between 1.5 and 3', [{ lo: [1.4], hi: [1.5] }], R) === 'enclosed', false);
  eq(enclosureTrust('x^2 = 2\nx >= 1', [{ lo: [1.4], hi: [1.5] }], R), 'enclosed');
  eq(enclosureTrust('x^2 = 2\nx <= 1', [{ lo: [1.4], hi: [1.5] }], R) === 'enclosed', false);
  eq(enclosureTrust('x^2 = 2\nx >= 1.45', [{ lo: [1.4], hi: [1.5] }], R) === 'enclosed', false);
});

test('enclosure verdicts match the oracle on random boxes around the roots of a product', () => {
  const r = rng(5150);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const widths = [1 / 64, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 3 / 2];
  let yes = 0, no = 0;
  for (let t = 0; t < 200; t++) {
    const roots = new Set();
    while (roots.size < 3) roots.add(int(-4, 4));
    const sheet = [...roots].map(v => '(x - ' + v + ')').join(' * ') + ' = 0';
    const list = [];
    for (let k = r() < 0.8 ? 1 : 2; k > 0; k--) {
      const nearRoot = r() < 0.8;
      const c = nearRoot ? [...roots][int(0, 2)] + int(-2, 2) / 8 : int(-24, 24) / 4, w = widths[int(0, 6)];
      list.push({ lo: [c - w], hi: [c + w] });
    }
    const mid = (list[0].lo[0] + list[0].hi[0]) / 2;
    const accepted = enclosureTrust(sheet, list, [mid]) === 'enclosed';
    eq(accepted, checkCertificate(sheet, { kind: 'enclosure', boxes: list }).ok, sheet + ' ' + JSON.stringify(list));
    if (accepted) yes++;
    else no++;
  }
  ok(yes >= 30 && no >= 30, yes + ' ' + no);
});

test('a two-unknown system with a defined name, a power and a division is enclosed and agrees with the oracle', () => {
  const sheet = 'r = x^2 + y^2\nr = 4\nx*y = 1';
  const s = Math.sqrt(2 + Math.sqrt(3)), t = Math.sqrt(2 - Math.sqrt(3));
  const roots = [[s, t], [t, s], [-s, -t], [-t, -s]];
  const boxes = roots.map(c => boxAround(c, 1e-6));
  eq(enclosureTrust(sheet, boxes, roots[0]), 'enclosed');
  eq(checkCertificate(sheet, { kind: 'enclosure', boxes }).ok, true);
  eq(enclosureTrust(sheet, [boxAround([1, 1], 1e-6)], [1, 1]) === 'enclosed', false);
  eq(enclosureTrust('x / y = 1\nx + y = 2', [boxAround([1, 1], 0.01)], [1, 1]), 'enclosed');
  eq(enclosureTrust('x / y = 1\nx + y = 2', [{ lo: [0.5, -1], hi: [1.5, 1] }], [1, 0]) === 'enclosed', false);
});

test('sheets that are not square systems of equations, and the gap kind, never reach enclosed trust', () => {
  eq(enclosureTrust('x^2 + y = 2', [boxAround([1, 1], 0.01)], [1, 1]) === 'enclosed', false);
  eq(enclosureTrust('minimize x\nx^2 = 2', [{ lo: [1.4], hi: [1.5] }], [1.41]) === 'enclosed', false);
  eq(enclosureTrust('whole x\nx^2 = 4', [{ lo: [1.9], hi: [2.1] }], [2]) === 'enclosed', false);
  const M = build('minimize 3 + (x - 1)^2 + (x + 2)^2');
  eq(M.err, -1);
  eq(trust('minimize 0 + x^2', optimal([0]), { kind: 'gap', lower: -0.001, upper: 0, xUpper: [0], box: { lo: [-1], hi: [1] } }) === 'enclosed', false);
  const noArray = build('x^2 = 2');
  eq(certify(noArray, { status: 'solved', x: [1.41], resid: 0 }, { kind: 'enclosure', boxes: [{ lo: [1.4], hi: [1.5] }] }, CTX), 'enclosed');
  eq(certify(noArray, { status: 'solved', x: null, resid: 0 }, { kind: 'enclosure', boxes: [{ lo: [1.4], hi: [1.5] }] }, CTX) === 'enclosed', false);
  eq(certify(noArray, { status: 'solved', x: [], resid: 0 }, { kind: 'enclosure', boxes: [{ lo: [1.4], hi: [1.5] }] }, CTX) === 'enclosed', false);
});
