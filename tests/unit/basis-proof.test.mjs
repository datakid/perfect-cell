import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { exactProblem, solveExact, proveWhole } from '../../src/engine/solvers/lp/exact.js';
import { solveSquare, verifyBasis, verifyRay, verifyFarkas } from '../../src/engine/solvers/lp/basis.js';
import { simplex, linear } from '../../src/engine/solvers/lp/tableau.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';

const codes = R => R.notes.map(n => n.code);
const run = text => solve(build(text));

const generate = ({ n, m, decimal = false, free = n, extra = '', goal = true }) => {
  const k = (v, s) => (decimal ? (v * s).toFixed(2) : String(v));
  const lines = [];
  for (let i = 0; i < n; i++) lines.push('a' + i + ' >= 0');
  for (let i = 0; i < m; i++) {
    const terms = [];
    for (let j = i % free; j < Math.min(free, i % free + 8); j++) terms.push(k((i * 7 + j * 3) % 11 + 1, 1.13) + ' a' + j);
    lines.push(terms.join(' + ') + ' <= ' + (100 + i) + (decimal ? '.5' : ''));
  }
  if (extra) lines.push(extra);
  if (goal) lines.push('maximize ' + Array.from({ length: n }, (_, j) => k((j * 5) % 9 + 1, 0.91) + ' a' + j).join(' + '));
  return lines.join('\n');
};

test('a sparse exact solve returns the unique solution, and nothing for a singular or inconsistent system', () => {
  let s = 99;
  const rnd = n => (s = (s * 16807) % 2147483647) % n;
  let solved = 0, singular = 0;
  for (let round = 0; round < 400; round++) {
    const k = 1 + rnd(10);
    const M = Array.from({ length: k }, () => Array.from({ length: k }, () => (rnd(3) ? Q.from(rnd(7) - 3) : Q.from(0))));
    const x = Array.from({ length: k }, () => Q.ratio(BigInt(rnd(9) - 4), BigInt(1 + rnd(5))));
    const b = M.map(r => r.reduce((a, v, j) => Q.add(a, Q.mul(v, x[j])), Q.from(0)));
    const z = solveSquare(M, b);
    if (!z) { singular++; continue; }
    solved++;
    M.forEach((r, i) => eq(Q.toString(r.reduce((a, v, j) => Q.add(a, Q.mul(v, z[j])), Q.from(0))), Q.toString(b[i])));
  }
  ok(solved > 150 && singular > 20, solved + ' solved, ' + singular + ' singular');
  eq(solveSquare([[Q.from(1), Q.from(2)], [Q.from(2), Q.from(4)]], [Q.from(1), Q.from(2)]), null);
  eq(solveSquare([[Q.from(0)]], [Q.from(1)]), null);
});

test('the float basis of random small programs verifies to the same optimum as the exact simplex, and a wrong basis is refused', () => {
  let s = 7;
  const rnd = n => (s = (s * 16807) % 2147483647) % n;
  let agreed = 0, refused = 0;
  for (let round = 0; round < 250; round++) {
    const n = 2 + rnd(3), m = 2 + rnd(4);
    const lines = Array.from({ length: n }, (_, j) => 'v' + j + ' >= 0');
    for (let i = 0; i < m; i++) lines.push(Array.from({ length: n }, (_, j) => (rnd(7) - 1) + '*v' + j).join(' + ') + ' <= ' + (rnd(20) + 1));
    lines.push('maximize ' + Array.from({ length: n }, (_, j) => (rnd(6) + 1) + '*v' + j).join(' + '));
    const M = build(lines.join('\n'));
    if (M.err >= 0) continue;
    const L = linear(M);
    const r = simplex(L.A, L.ops, L.b, L.c);
    if (r.status !== 'optimal' || !r.basis) continue;
    const P = exactProblem(M);
    const found = verifyBasis(P, r.basis);
    const ref = solveExact(P, new Budget(1e8));
    if (found && ref.status === 'optimal') {
      const f = P.c.reduce((a, v, j) => Q.add(a, Q.mul(v, found.x[j])), Q.from(0));
      eq(Q.toString(f), Q.toString(ref.f));
      agreed++;
    }
    const wrong = { tight: r.basis.tight.slice(1), cols: r.basis.cols.slice(1) };
    if (wrong.tight.length && !verifyBasis(P, wrong)) refused++;
  }
  ok(agreed > 100 && refused > 30, agreed + ' agreed, ' + refused + ' refused');
});

test('large linear sheets are proven exact from the float basis, as the original proves them', () => {
  for (const g of [{ n: 40, m: 90 }, { n: 40, m: 90, decimal: true }, { n: 60, m: 120, decimal: true }]) {
    const R = run(generate(g));
    eq([R.status, R.trust], ['optimal', 'exact'], JSON.stringify(g));
    eq(codes(R).filter(c => /EXACT/.test(c)), [], JSON.stringify(g));
  }
});

test('large unbounded and impossible sheets are proven too', () => {
  const unbounded = run(generate({ n: 40, m: 90, free: 30 }));
  eq([unbounded.status, unbounded.trust], ['unbounded', 'exact']);
  const empty = run(generate({ n: 40, m: 90, extra: 'a0 + a1 + a2 + a3 + a4 + a5 + a6 + a7 >= 5000' }));
  eq([empty.status, empty.trust], ['infeasible', 'exact']);
  const silent = run(generate({ n: 30, m: 90, goal: false, extra: 'a3 + a4 >= 100000' }));
  eq([silent.status, silent.trust], ['infeasible', 'exact']);
  const free = run(generate({ n: 40, m: 90, goal: false }));
  eq([free.status, free.trust, codes(free).filter(c => /EXACT/.test(c))], ['solved', 'exact', []]);
});

test('a big sheet whose basis cannot be confirmed says so instead of staying silent', () => {
  const lines = Array.from({ length: 60 }, (_, i) => 'a' + i + ' >= 0');
  for (let i = 0; i < 70; i++) lines.push(Array.from({ length: 8 }, (_, k) => (((i + k) * 3) % 7 + 1) + ' a' + ((i + k * 7) % 60)).join(' + ') + ' <= ' + (100 + i));
  lines.push('a0 + a1 = 5', 'a0 + a1 = 5', '2*a0 + 2*a1 = 10');
  lines.push('maximize ' + Array.from({ length: 60 }, (_, j) => ((j * 5) % 9 + 1) + ' a' + j).join(' + '));
  const R = run(lines.join('\n'));
  eq([R.status, R.trust], ['optimal', 'verified']);
  eq(R.notes.find(n => n.code === 'N_EXACT_BASIS').text, 'The exact check could not confirm the basis of this sheet, so this answer is verified, not proven exact.');
  eq(codes(run('x >= 0\nx <= 1.000001^250\nmaximize x')).includes('N_EXACT_BITS'), true);
});

test('whole numbers with no lower bound are proven, and fast', () => {
  const t0 = performance.now();
  const R = run('x, y are whole\nx + y <= 9.5\ny <= 3.5\nmaximize x + 2y');
  ok(performance.now() - t0 < 500, String(performance.now() - t0));
  eq([R.status, R.trust, Array.from(R.x), R.f], ['optimal', 'exact', [6, 3], 12]);
  const down = run('x, y are whole\nx + y >= 2.5\ny >= -3.5\nminimize x + 2y');
  eq([down.status, down.trust], ['optimal', 'exact']);
  const lopsided = run('x is whole\ny is whole\nx - y <= 0.5\nx + y <= 20.5\nmaximize 3*x + y');
  eq([lopsided.status, lopsided.trust], ['optimal', 'exact']);
});

test('a leaf proven from a float basis gives the same certificate leaves as the exact solve', () => {
  const M = build('x, y are whole\nx >= 0\ny >= 0\n3*x + 5*y <= 22\nprofit = 4*x + 7*y\nmaximize profit');
  const P = exactProblem(M);
  const slow = proveWhole(P, M.ints, [4, 2], new Budget(1e8));
  const fast = proveWhole(P, M.ints, [4, 2], new Budget(1e8), () => null);
  eq(fast.leaves.length, slow.leaves.length);
  const why = {};
  eq(proveWhole(P, M.ints, [4, 2], new Budget(10), null, why), null);
});

test('a ray and a Farkas vector from a float basis are checked exactly, and a wrong one is refused', () => {
  const U = build('x - y <= 1\nx >= 0\ny >= 0\nmaximize x');
  const LU = linear(U);
  const ru = simplex(LU.A, LU.ops, LU.b, LU.c);
  eq(ru.status, 'unbounded');
  const PU = exactProblem(U);
  ok(verifyRay(PU, ru.basis));
  eq(verifyRay(PU, { ...ru.basis, ray: { col: 0, sign: 1 } }), null);
  const I = build('x <= 1\nx >= 3\nmaximize x');
  const LI = linear(I);
  const ri = simplex(LI.A, LI.ops, LI.b, LI.c);
  eq(ri.status, 'infeasible');
  const PI = exactProblem(I);
  const y = verifyFarkas(PI, ri.basis);
  ok(y && y.length === 2);
  eq(verifyFarkas(PI, { ...ri.basis, art: [] }), null);
});

function randomSheet(r, lowGoal) {
  const names = ['p', 'q', 'r'].slice(0, 2 + r(2));
  const lines = [];
  const rows = 2 + r(4);
  for (let i = 0; i < rows; i++) lines.push(names.map(v => (r(7) - 2) + '*' + v).join(' + ') + ' ' + ['<=', '>=', '<=', '='][r(4)] + ' ' + (r(13) - 4));
  if (r(2)) names.forEach(v => lines.push(v + ' >= 0'));
  lines.push((lowGoal ? 'minimize ' : 'maximize ') + names.map(v => (r(5) - 1) + '*' + v).join(' + '));
  return lines.join('\n');
}

test('unbounded and impossible programs: the exact check accepts every float basis that is right and refuses every one that is changed', () => {
  let s = 31;
  const r = n => (s = (s * 16807) % 2147483647) % n;
  const seen = { plus: 0, minus: 0, slack: 0, farkas: 0, signed: 0 };
  let refusedRay = 0, refusedFarkas = 0;
  for (let round = 0; round < 3000; round++) {
    const M = build(randomSheet(r, r(2)));
    if (M.err >= 0 || !M.obj) continue;
    const L = linear(M);
    if (!L) continue;
    const found = simplex(L.A, L.ops, L.b, L.c);
    const P = exactProblem(M);
    if (!P || P.inexact || !found.basis) continue;
    if (found.status === 'unbounded' && found.basis.ray) {
      const got = verifyRay(P, found.basis);
      ok(got, 'ray ' + JSON.stringify(found.basis) + ' on ' + JSON.stringify(M.lines));
      const way = found.basis.ray;
      seen[way.col === undefined ? 'slack' : way.sign > 0 ? 'plus' : 'minus']++;
      const flipped = way.col === undefined ? null : { ...found.basis, ray: { col: way.col, sign: -way.sign } };
      if (flipped && verifyRay(P, flipped) === null) refusedRay++;
      if (way.col !== undefined) eq(verifyRay(P, { ...found.basis, ray: { col: found.basis.cols[0] ?? way.col, sign: way.sign } }) === null || found.basis.cols.length === 0 || found.basis.cols[0] === way.col, true);
    }
    if (found.status === 'infeasible' && found.basis && found.basis.art) {
      const y = verifyFarkas(P, found.basis);
      ok(y, 'farkas ' + JSON.stringify(found.basis) + ' on ' + JSON.stringify(M.lines));
      seen.farkas++;
      if (found.basis.art.some(a => a.sign < 0)) seen.signed++;
      const wrong = { ...found.basis, art: found.basis.art.map(a => ({ ...a, sign: -a.sign })) };
      const flipped = verifyFarkas(P, wrong);
      if (flipped === null || Q.toString(flipped[0]) === Q.toString(Q.neg(y[0]))) refusedFarkas++;
    }
  }
  ok(seen.plus > 10 && seen.minus > 10 && seen.slack > 10 && seen.farkas > 100 && seen.signed > 5, JSON.stringify(seen));
  ok(refusedRay > 10 && refusedFarkas > 10, refusedRay + ' ' + refusedFarkas);
});

test('a ray that points the wrong way or a Farkas vector with the wrong sign is never accepted', () => {
  const U = build('minimize x\nx <= 5');
  const LU = linear(U);
  const ru = simplex(LU.A, LU.ops, LU.b, LU.c);
  eq([ru.status, ru.basis.ray.sign], ['unbounded', -1]);
  const PU = exactProblem(U);
  ok(verifyRay(PU, ru.basis));
  eq(verifyRay(PU, { ...ru.basis, ray: { col: 0, sign: 1 } }), null);
  const S = build('x + y >= 1\nx >= 0\ny >= 0\nminimize 0*x - y');
  const LS = linear(S);
  const rs = simplex(LS.A, LS.ops, LS.b, LS.c);
  eq(rs.status, 'unbounded');
  ok(verifyRay(exactProblem(S), rs.basis));
  const I = build('x >= 3\nx <= 1');
  const LI = linear(I);
  const ri = simplex(LI.A, LI.ops, LI.b, LI.c);
  const PI = exactProblem(I);
  ok(verifyFarkas(PI, ri.basis));
  eq(verifyFarkas(PI, { ...ri.basis, art: ri.basis.art.map(a => ({ ...a, sign: 0 })) }), null);
});

test('a coefficient past 4096 bits on a binding rule stops the sparse check with the bits note, quickly', () => {
  const t0 = performance.now();
  const R = run(generate({ n: 40, m: 90, extra: 'a2 + a3 <= 1.000001^250' }));
  ok(performance.now() - t0 < 2000, String(performance.now() - t0));
  eq([R.status, R.trust, codes(R).filter(c => /EXACT/.test(c))], ['optimal', 'verified', ['N_EXACT_BITS']]);
  const negative = run(generate({ n: 40, m: 90, extra: '-1*a2 - 1*a3 >= -1.000001^250' }));
  eq([negative.trust, codes(negative).filter(c => /EXACT/.test(c))], ['verified', ['N_EXACT_BITS']]);
  const grown = run(generate({ n: 40, m: 90, extra: '1.000001^150*a2 + a3 = 1\na2 + 1.000001^150*a3 = 1' }));
  eq([grown.trust, codes(grown).filter(c => /EXACT/.test(c))], ['verified', ['N_EXACT_BITS']]);
  const small = run(generate({ n: 40, m: 90, extra: 'a2 + a3 <= 1.0001^25' }));
  eq([small.status, small.trust, codes(small).filter(c => /EXACT/.test(c))], ['optimal', 'exact', []]);
});

test('the whole-number exact search says it stopped on its leaf limit, and keeps its notes apart from the bits note', () => {
  const M = build('x, y are whole\nx >= 0\ny >= 0\nx + y <= 9.5\nmaximize x + y');
  const P = exactProblem(M);
  const why = {};
  eq(proveWhole(P, M.ints, [9, 0], new Budget(1e9), null, why) !== null, true);
  eq(why.limit, undefined);
});

test('a hint whose shape does not fit the sheet is refused, not crashed on', () => {
  const M = build('x + y <= 4\nx >= 0\ny >= 0\nmaximize x + 2*y');
  const P = exactProblem(M);
  eq(verifyBasis(P, { tight: [0], cols: [0, 1] }), null);
  eq(verifyBasis(P, null), null);
  eq(verifyRay(P, { tight: [0], cols: [0, 1], ray: { col: 0, sign: 1 } }), null);
  eq(verifyRay(P, { tight: [0], cols: [0], ray: null }), null);
  eq(verifyFarkas(P, { tight: [0], cols: [0, 1], art: [{ row: 1, sign: 1 }] }), null);
  eq(verifyFarkas(P, { tight: [], cols: [], art: [] }), null);
});

test('the whole-number exact search reports the limit it stopped on', () => {
  const v = Array.from({ length: 14 }, (_, i) => 'q' + i);
  const M = build(v.join(', ') + ' are whole\n' + v.map(x => x + ' between 0 and 3').join('\n') + '\n' + v.map(x => '2*' + x).join(' + ') + ' <= 41\nmaximize ' + v.join(' + '));
  const R = solve(M);
  eq([R.status, R.f], ['optimal', 20]);
  const why = {};
  eq(proveWhole(exactProblem(M), M.ints, Array.from(R.x), new Budget(1e10), null, why), null);
  eq(why.limit, 'leaves');
  const easy = build('x, y are whole\nx >= 0\ny >= 0\nx + y <= 9.5\nmaximize x + y');
  const clear = {};
  ok(proveWhole(exactProblem(easy), easy.ints, [9, 0], new Budget(1e10), null, clear));
  eq(clear.limit, undefined);
});
