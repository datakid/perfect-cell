import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { certify } from '../../src/engine/audit/certify.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { solveQP } from '../../src/engine/solvers/qp.js';
import { quadraticProblem, solveQuadratic } from '../../src/engine/solvers/qp-sheet.js';
import { checkCertificate } from '../oracle/check-cert.mjs';
import { rng, randomQP, sheetOf } from '../lib/random-qp.mjs';

const show = p => p && { n: p.n, H: p.H.map(r => r.map(Q.toString)), c: p.c.map(Q.toString), rows: p.rows.map(r => ({ a: r.a.map(Q.toString), op: r.op, b: Q.toString(r.b) })) };
const problem = sheet => show(quadraticProblem(build(sheet)));
const solve = sheet => solveQuadratic(build(sheet), new Budget(Infinity));
const trustOf = (sheet, out) => certify(build(sheet), { status: out.status, x: out.x || [], resid: 0 }, out.certificate, { sheetClass: 'quadratic', completeSearch: true });

test('the problem is read exactly: Hessian and gradient of the minimisation form, rows as rationals', () => {
  eq(problem('minimize x^2 + y^2 - 2*x - 4*y\nx + y <= 2'), { n: 2, H: [['2', '0'], ['0', '2']], c: ['-2', '-4'], rows: [{ a: ['1', '1'], op: '<=', b: '2' }] });
  eq(problem('maximize 4*x - x^2\nx <= 1'), { n: 1, H: [['2']], c: ['-4'], rows: [{ a: ['1'], op: '<=', b: '1' }] });
  eq(problem('minimize 7 + x^2 + x*y + y^2 - x'), { n: 2, H: [['2', '1'], ['1', '2']], c: ['-1', '0'], rows: [] });
  eq(problem('area = w*w\nminimize area - 4*w + 50% * w'), { n: 1, H: [['2']], c: ['-7/2'], rows: [] });
  eq(problem('minimize 0.25*x^2 + x\n2*x + 1 >= x - 3\nx <= 10'), { n: 1, H: [['1/2']], c: ['1'], rows: [{ a: ['1'], op: '>=', b: '-4' }, { a: ['1'], op: '<=', b: '10' }] });
  eq(problem('minimize x^2\nx >= 1/3').rows, [{ a: ['1'], op: '>=', b: '1/3' }]);
  eq(problem('minimize 5\nx >= 1'), { n: 1, H: [['0']], c: ['0'], rows: [{ a: ['1'], op: '>=', b: '1' }] });
});

test('anything that is not a quadratic goal under affine rows with exact constants is left to the other paths', () => {
  for (const sheet of ['minimize x^3\nx >= 0', 'minimize x\nx^2 <= 4', 'minimize 0 + pi*x^2', 'minimize 1/x\nx >= 1', 'minimize x^2\nwhole x\nx >= 1', 'x >= 1', 'minimize x^2\nx >= pi', 'minimize x^2\nx >= (', 'minimize sqrt(x)\nx >= 1', 'minimize x^2.5\nx >= 1']) {
    eq(problem(sheet), null, sheet);
  }
  const many = Array.from({ length: 13 }, (_, i) => 'v' + i);
  eq(problem('minimize ' + many.map(v => v + '^2').join(' + ') + '\n' + many.map(v => v + ' >= 0').join('\n')), null);
  eq(problem('minimize ' + many.slice(0, 12).map(v => v + '^2').join(' + ') + '\n' + many.slice(0, 12).map(v => v + ' >= 0').join('\n')).n, 12);
});

test('optimal, infeasible, unbounded and non-convex outcomes carry the right certificate or none', () => {
  const project = solve('minimize x^2 + y^2 - 2*x - 4*y\nx + y <= 2');
  eq([project.status, project.x, project.convex], ['optimal', [0.5, 1.5], true]);
  eq(project.certificate, { kind: 'qp-kkt', x: ['1/2', '3/2'], lam: ['-1'], active: [0], H: [['2', '0'], ['0', '2']], psd: 'exact' });
  eq(trustOf('minimize x^2 + y^2 - 2*x - 4*y\nx + y <= 2', project), 'exact');
  const concave = solve('maximize 4*x - x^2\nx <= 1');
  eq([concave.status, concave.x], ['optimal', [1]]);
  eq(trustOf('maximize 4*x - x^2\nx <= 1', concave), 'exact');
  const infeasible = solve('minimize x^2\nx >= 5\nx <= 3');
  eq(infeasible.status, 'infeasible');
  eq(infeasible.certificate.kind, 'lp-infeasible');
  eq(trustOf('minimize x^2\nx >= 5\nx <= 3', infeasible), 'exact');
  const unbounded = solve('minimize x\nx <= 3');
  eq([unbounded.status, unbounded.certificate], ['unbounded', null]);
  const nonconvex = solve('maximize x^2\nx <= 1\nx >= -1');
  eq([nonconvex.status, nonconvex.certificate], ['nonconvex', null]);
  const reduced = solve('minimize x^2 - y^2\ny + 0 = 1');
  eq([reduced.status, reduced.convex, reduced.certificate], ['optimal', false, null]);
  eq(reduced.x, [0, 1]);
});

test('a budget that is too small ends in limit, not in a wrong answer', () => {
  const out = solveQuadratic(build('minimize x^2 + y^2 - 2*x - 4*y\nx + y <= 2\nx >= 0\ny >= 0'), new Budget(1));
  eq(out.status, 'limit');
  eq(out.certificate, null);
});

test('random convex programs: the sheet path agrees with the solver and every certificate is accepted by certify and by the oracle', () => {
  const r = rng(31415);
  let optimal = 0, infeasible = 0, unbounded = 0;
  for (let t = 0; t < 150; t++) {
    const p = randomQP(r);
    const sheet = sheetOf(p);
    const M = build(sheet);
    if (M.err >= 0) continue;
    const out = solveQuadratic(M, new Budget(Infinity));
    ok(out, sheet);
    const direct = solveQP(quadraticProblem(M), new Budget(Infinity));
    eq(out.status, direct.status, sheet);
    if (out.status === 'optimal') {
      optimal++;
      eq(out.x, direct.x.map(Q.toNumber));
      eq(trustOf(sheet, out), 'exact', sheet);
      eq(checkCertificate(sheet, out.certificate).ok, true, sheet);
    } else if (out.status === 'infeasible') {
      infeasible++;
      eq(trustOf(sheet, out), 'exact', sheet);
    } else if (out.status === 'unbounded') unbounded++;
  }
  ok(optimal >= 50 && infeasible >= 3, [optimal, infeasible, unbounded].join(' '));
});
