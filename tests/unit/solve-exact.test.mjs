import { test, eq, ok } from '../lib/t.mjs';
import { build, solve, examples } from '../../src/engine/index.js';

const run = text => solve(build(text));
const codes = R => R.notes.map(n => n.code);

test('solve: the loan example reads proven exact, with the value a closed form gives', () => {
  const R = run(examples[1].t);
  eq([R.status, R.trust], ['solved', 'exact']);
  const r = 0.065 / 12;
  const loan = 1500 * (1 - Math.pow(1 + r, -360)) / r;
  ok(Math.abs(R.x[0] - loan) < 1e-6 * loan, R.x[0] + ' against ' + loan);
});

test('solve: whole powers up to 512 stay exact, 513 turns the value into a double and caps the label', () => {
  eq(run('x >= 0\nx <= 1.5^512\nmaximize x').trust, 'exact');
  eq(run('x >= 0\nx <= 1.5^513\nmaximize x').trust, 'verified');
  eq(run('y >= 0\nx >= 0\ny + 2^-3 * x <= 4\nmaximize x + y').trust, 'exact');
  eq(run('x + 0^-1 <= 3').trust === 'exact', false);
  eq(run('x^-1 <= 2').trust === 'exact', false);
});

test('solve: a tolerance line does not cap a sheet that is exactly solvable', () => {
  const R = run('x + y = 10\nx - y = 2\ntolerance 1e-9');
  eq([R.status, R.trust], ['solved', 'exact']);
  eq(codes(R).includes('N_TOL_OVERRIDES_EXACT'), false);
  const O = run('x + y <= 4\nmaximize x + y\ntolerance 1e-6');
  eq([O.status, O.trust], ['optimal', 'exact']);
});

test('solve: a point found only within the tolerance of an exactly infeasible sheet is verified and says so', () => {
  const R = run('x = ?\nx + 0 = 1\nx + 0 = 1.0005\ntolerance 1e-3');
  eq([R.status, R.trust], ['solved', 'verified']);
  const note = R.notes.find(n => n.code === 'N_TOL_OVERRIDES_EXACT');
  eq(note.text, 'Exactly infeasible; within tolerance 1e−3 at these values');
  eq(codes(R).filter(c => c === 'N_TOL_OVERRIDES_EXACT').length, 1);
});

test('solve: exact infeasibility with a tolerance too small to matter is still proven', () => {
  const R = run('x + 0 = 1\nx + 0 = 1.5\ntolerance 1e-3');
  eq([R.status, R.trust], ['infeasible', 'exact']);
  eq(codes(R).includes('N_TOL_OVERRIDES_EXACT'), false);
  const none = run('x = ?\nx + 0 = 1\nx + 0 = 1.0005');
  eq([none.status, none.trust], ['infeasible', 'exact']);
});

test('solve: a tolerance on a sheet that is not linear says nothing about overriding and is not exact', () => {
  const R = run('x^2 = 2\nx >= 0\ntolerance 1e-11');
  eq([R.status, R.trust], ['solved', 'verified']);
  eq(codes(R).includes('N_TOL_OVERRIDES_EXACT'), false);
});

test('solve: powers of constants are read with their sign and direction, and a zero base with a negative exponent is not exact', () => {
  const at = text => {
    const R = run(text);
    return [R.trust, R.x[0]];
  };
  eq(at('x <= 0.5^-2\nmaximize x'), ['exact', 4]);
  eq(at('x >= (0 - 2)^3\nminimize x'), ['exact', -8]);
  eq(at('x >= (0 - 2)^-3\nminimize x'), ['exact', -0.125]);
  eq(at('x <= 2^0\nmaximize x'), ['exact', 1]);
  eq(at('x <= 7^1\nmaximize x'), ['exact', 7]);
  eq(at('x <= 2^-1\nmaximize x'), ['exact', 0.5]);
  eq(run('x <= 0^-1\nmaximize x').trust === 'exact', false);
  eq(run('x <= 2^-513\nmaximize x').trust, 'verified');
  eq(run('x <= (3.5 + 0.1)^500\nmaximize x').trust, 'exact');
});

test('solve: numbers past 4096 bits stop the exact check with a note, and keep the float answer verified', () => {
  for (const text of ['x >= 0\nx <= 1.000001^250\nmaximize x', 'x + y <= 1.000001^250\nx >= 0\ny >= 0\nmaximize x + 2*y', 'x + 1.000001^250 * y = 3\nx - y = 1\nminimize x']) {
    const R = run(text);
    eq(R.trust, 'verified', text);
    eq(codes(R).filter(c => c === 'N_EXACT_BITS').length, 1, text);
    eq(R.notes.find(n => n.code === 'N_EXACT_BITS').text, 'Numbers grew too large for the exact check, so this answer is verified, not proven exact.');
  }
  eq(codes(run('x >= 0\nx <= 1.000001^20\nmaximize x')).includes('N_EXACT_BITS'), false);
  eq(codes(run('x + y = 10\nx - y = 2')).includes('N_EXACT_BITS'), false);
});

const dense = (n, m, seed, digits = 0) => {
  let s = seed;
  const r = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const coefficient = () => (digits ? (1 + r() * 9).toFixed(digits) : String(1 + Math.floor(r() * 9)));
  const v = Array.from({ length: n }, (_, i) => 'v' + i);
  const rows = [];
  for (let k = 0; k < m; k++) rows.push(v.map(x => coefficient() + '*' + x).join(' + ') + ' <= ' + (100 + Math.floor(r() * 500)));
  return v.map(x => x + ' >= 0').join('\n') + '\n' + rows.join('\n') + '\nmaximize ' + v.map(x => coefficient() + '*' + x).join(' + ');
};

test('solve: dense linear sheets with 2500 cells are proven exact, and a work limit that is hit says nothing and keeps verified', () => {
  eq(run(dense(25, 75, 6)).trust, 'exact');
  eq(run(dense(30, 50, 6)).trust, 'exact');
  const heavy = run(dense(25, 75, 6, 6));
  eq(heavy.status, 'optimal');
  eq(heavy.trust, 'verified');
  eq(codes(heavy).includes('N_EXACT_BITS'), false);
});

test('solve: sheets larger than 2500 cells are proven from the float basis, not skipped', () => {
  eq(run(dense(26, 75, 6)).trust, 'exact');
  eq(run(dense(40, 75, 6)).trust, 'exact');
  eq(run(dense(25, 75, 5)).trust, 'exact');
});

test('solve: tolerance on an exactly infeasible sheet is reported for optimal answers too, and a default tolerance is not reported', () => {
  const R = run('x + 0 = 1\nx + 0 = 1.0005\nmaximize x\ntolerance 1e-3');
  eq([R.status, R.trust], ['optimal', 'verified']);
  eq(codes(R).filter(c => c === 'N_TOL_OVERRIDES_EXACT').length, 1);
  const close = run('x + 0 = 1\nx + 0 = 1.0000000001');
  eq([close.status, close.trust], ['solved', 'verified']);
  eq(codes(close).includes('N_TOL_OVERRIDES_EXACT'), false);
});
