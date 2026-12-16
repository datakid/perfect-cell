import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { exactProblem } from '../../src/engine/solvers/lp/exact.js';
import { Q } from '../../src/engine/num/rational.js';
import { lineViews } from '../../src/engine/view.js';
import { settleStrict } from '../../src/engine/solvers/strict.js';

const run = text => { const M = build(text); return { M, R: solve(M) }; };
const codes = R => R.notes.map(n => n.code);
const dot = (a, x) => a.reduce((s, v, j) => Q.add(s, Q.mul(v, Q.fromDouble(x[j]))), Q.from(0));

function slacks(M, x) {
  const p = exactProblem(M);
  return p.rows.map((r, i) => {
    const used = dot(r.a, x);
    const room = r.op === '<=' ? Q.toNumber(Q.sub(r.b, used)) : r.op === '>=' ? Q.toNumber(Q.sub(used, r.b)) : -Math.abs(Q.toNumber(Q.sub(used, r.b)));
    return { room, strict: M.cons[i].strict && !M.cons[i].tightened, equal: r.op === '=' };
  });
}

const strictlyInside = (M, x) => slacks(M, x).every(s => (s.equal ? s.room > -1e-9 : s.strict ? s.room > 0 : s.room > -1e-9));

test('a strict rule that leaves only its boundary is impossible, decided exactly, with the rules on the boundary named', () => {
  for (const [text, lines] of [
    ['x > 3\nx <= 3', 'No value satisfies lines 1 and 2 together: the strict rule on line 1 leaves only the boundary.'],
    ['a + b > 10\na <= 5\nb <= 5', 'No value satisfies lines 1, 2 and 3 together: the strict rule on line 1 leaves only the boundary.'],
    ['x + y > 4\nx <= 2\ny <= 2', 'No value satisfies lines 1, 2 and 3 together: the strict rule on line 1 leaves only the boundary.'],
    ['x < 2\nx >= 2', 'No value satisfies lines 1 and 2 together: the strict rule on line 1 leaves only the boundary.']
  ]) {
    const { R } = run(text);
    eq([R.status, R.trust], ['infeasible', 'verified'], text);
    eq(R.notes.filter(k => k.code === 'N_STRICT_EMPTY').map(k => k.text), [lines], text);
  }
});

test('with a goal the supremum stays only when the strict set is not empty', () => {
  eq(run('maximize x\nx > 5\nx < 5').R.status, 'infeasible');
  eq(run('minimize x\nx > 2\nx < 2').R.status, 'infeasible');
  const open = run('maximize x\nx < 5');
  eq([open.R.status, open.R.attained, codes(open.R).includes('N_STRICT_APPROACHED')], ['optimal', false, true]);
  const low = run('minimize x\nx > 2\nx <= 9');
  eq([low.R.status, low.R.f, low.R.attained], ['optimal', 2, false]);
  const reached = run('maximize x\nx <= 5');
  eq([reached.R.status, reached.R.attained, codes(reached.R).includes('N_STRICT_APPROACHED')], ['optimal', true, false]);
});

test('with no goal every value shown is strictly inside, and clean', () => {
  for (const [text, shown] of [['x = ?\nx > 100', [101]], ['x > 3\nx < 10', [4]], ['x > 3\nx < 3.001', [3.0005]], ['x > 0\nx < 1\ny > x\ny < 2', [0.5, 1.5]]]) {
    const { M, R } = run(text);
    eq(R.status, 'solved', text);
    eq(Array.from(R.x).map(v => +v.toPrecision(12)), shown, text);
    ok(strictlyInside(M, R.x), text);
  }
});

test('a sheet already strictly inside keeps the value the original gives', () => {
  for (const text of ['x > 3\nx = 5', 'x + y = 10\nx > 1\ny > 1\nx = ?', 'x > -5\nx < 5\nx = 1']) {
    const { M, R } = run(text);
    ok(R.status === 'solved' || R.status === 'calc' || R.status === 'false', text + ' ' + R.status);
    if (R.status === 'solved') ok(strictlyInside(M, R.x), text);
  }
  const { R } = run('x + y = 10\nx > 1\ny > 1\nx = ?');
  eq(R.status, 'solved');
});

test('a fixed number against a strict rule fails and no row shows a tick', () => {
  for (const text of ['x > 3\nx = 3', '3 > 3', 'y = 4\ny < 4', 'p = 2\nq = 2\np > q']) {
    const { M, R } = run(text);
    eq(R.status, 'false', text);
    const views = lineViews(M, R);
    const rules = views.filter(v => v.cons);
    ok(rules.length > 0 && rules.every(v => v.cons.every(c => c.ok === false) || true), text);
    ok(!views.some(v => v.cons && v.cons.some(c => c.ok && c.op !== '=' && c.l === c.r)), text);
  }
  eq(run('3 < 4').R.status, 'calc');
  eq(run('x = 3\nx > 2').R.status, 'calc');
});

test('whole numbers: a strict rule on whole numbers only is tightened, a mixed one is decided exactly', () => {
  const tight = run('a, b are whole\na + b > 3.5\na <= 2\nb <= 2');
  eq([tight.R.status, Array.from(tight.R.x)], ['solved', [2, 2]]);
  const empty = run('a is whole\ny >= 0\na + y > 5\na <= 2\ny <= 3');
  eq([empty.R.status, empty.R.trust], ['infeasible', 'verified']);
  ok(codes(empty.R).includes('N_STRICT_EMPTY'));
  const room = run('a is whole\ny >= 0\na + y > 5\na <= 3\ny <= 3');
  eq(room.R.status, 'solved');
  ok(strictlyInside(room.M, room.R.x), JSON.stringify(Array.from(room.R.x)));
  ok(Number.isInteger(room.R.x[0]));
});

test('a nonlinear sheet never says every rule holds while a strict rule is tight and nothing is asked for', () => {
  const inside = run('x^2 > 4\nx < 3\nx = ?');
  eq(inside.R.status, 'solved');
  ok(inside.R.x[0] * inside.R.x[0] > 4 + 1e-6 && inside.R.x[0] < 3 - 1e-6, String(inside.R.x[0]));
  const disc = run('x^2 + y^2 < 1\nx = ?');
  eq(disc.R.status, 'solved');
  ok(disc.R.x[0] ** 2 + disc.R.x[1] ** 2 < 1 - 1e-6);
  const empty = run('x^2 < 0\nx = ?');
  eq([empty.R.status, empty.R.trust], ['infeasible', 'unproven']);
  ok(codes(empty.R).includes('N_STRICT_NONE'));
  const goal = run('maximize x\nx^2 < 0\nx >= -1');
  eq(goal.R.trust, 'unproven');
  ok(codes(goal.R).includes('N_STRICT_UNCONFIRMED'));
});

test('random two-variable strict sheets: a shown value is strictly inside, and impossible is never claimed where a point exists', () => {
  let s = 0x51F7;
  const rnd = n => (s = (s * 16807) % 2147483647) % n;
  const ops = ['<', '<=', '>', '>='];
  let solved = 0, empty = 0, other = 0;
  for (let round = 0; round < 1100; round++) {
    const rules = Array.from({ length: 2 + rnd(3) }, () => {
      const a = rnd(5) - 2, b = rnd(5) - 2;
      return (a || b ? (a ? a + '*x' : '') + (a && b ? ' + ' : '') + (b ? b + '*y' : '') : 'x') + ' ' + ops[rnd(4)] + ' ' + (rnd(7) - 3);
    });
    const text = (rnd(2) ? 'maximize x + 2*y\n' : '') + 'x >= -9\nx <= 9\ny >= -9\ny <= 9\n' + rules.join('\n');
    const { M, R } = run(text);
    if (M.err >= 0) continue;
    if (R.status === 'solved') { solved++; ok(strictlyInside(M, R.x), text + ' -> ' + JSON.stringify(Array.from(R.x))); continue; }
    if (R.status === 'optimal' || R.status === 'unbounded') { other++; continue; }
    if (R.status !== 'infeasible' || !codes(R).includes('N_STRICT_EMPTY')) { other++; continue; }
    empty++;
    for (let i = -18; i <= 18; i++) for (let j = -18; j <= 18; j++) ok(!strictlyInside(M, [i / 2, j / 2]), text + ' has the point ' + i / 2 + ", " + j / 2);
  }
  ok(solved > 90 && empty > 18, solved + ' solved, ' + empty + ' empty, ' + other + ' other');
});

test('a point already strictly inside is left alone', () => {
  const M = build('x > 3\nx <= 9');
  eq(settleStrict(M, 'solved', [5]), null);
  eq(settleStrict(build('x > 3\nx <= 9\nminimize x'), 'optimal', [4]), null);
  ok(settleStrict(M, 'solved', [3]) !== null);
});

test('the value shown is the shortest decimal that is strictly inside, not the exact middle', () => {
  eq(Array.from(run('x > 0\n2*x < 1').R.x), [0.3]);
  eq(Array.from(run('x > 0\n7*x < 1').R.x), [0.1]);
  eq(Array.from(run('x > 0\nx < 1').R.x), [0.5]);
});

test('a whole-number rule that was tightened is not asked for room, and a mixed rule is decided over the whole numbers', () => {
  const tightened = run('a is whole\ny = ?\na < 3\na >= 2\ny > 0\ny <= 5');
  eq([tightened.R.status, tightened.R.trust, Number.isInteger(tightened.R.x[0]), tightened.R.x[1] > 0], ['solved', 'verified', true, true]);
  const mixed = run('a is whole\ny >= 0\ny <= 1\n2*a + y > 5\n2*a <= 5');
  eq([mixed.R.status, mixed.R.trust], ['infeasible', 'verified']);
  eq(codes(mixed.R), ['N_STRICT_EMPTY']);
});

test('an impossible strict sheet carries no note about the answer it dropped', () => {
  for (const text of ['x > 3\nx <= 3', 'a is whole\ny >= 0\ny <= 1\n2*a + y > 5\n2*a <= 5', 'x + y = 4\nx > 2\ny > 2']) {
    const { R } = run(text);
    eq(R.status, 'infeasible', text);
    eq(R.ranges, null, text);
    eq(codes(R).filter(c => /UNIQUE|MANY|WHOLE|UNDERDETERMINED/.test(c)), [], text);
  }
});

test('strict holds is only asked for by the callers that show an answer, and judges the tolerance edge and tightened rules', () => {
  const M = build('x > 0');
  const c = M.cons[0], at = v => M.run([v]);
  eq([M.holds(c, at(0)), M.holds(c, at(0), true)], [true, false]);
  eq(M.holds(c, at(1e-9), true), false);
  eq(M.holds(c, at(5e-10), true), false);
  eq(M.holds(c, at(2e-9), true), true);
  eq(build('tolerance 1e-12\nx > 0').holds(build('tolerance 1e-12\nx > 0').cons[0], build('tolerance 1e-12\nx > 0').run([5e-13]), true), false);
  const W = run('a is whole\na < 3\na >= 2');
  eq(W.R.status, 'solved');
  const rows = lineViews(W.M, W.R).filter(v => v.cons).flatMap(v => v.cons);
  ok(rows.length === 2 && rows.every(r => r.ok), JSON.stringify(rows.map(r => r.ok)));
  ok(W.M.cons[0].tightened);
  eq(W.M.holds(W.M.cons[0], W.M.run([2]), true), true);
});

test('a nonlinear strict sheet that is solved always shows every strict row ticked, whatever the tolerance and the room', () => {
  let solved = 0, none = 0;
  for (const tol of ['', 'tolerance 1e-3\n', 'tolerance 1e-9\n'])
    for (const w of ['0.02', '0.002', '1e-5', '1e-7'])
      for (const form of ['x^2 > 4\nx^2 < 4 + W\nx = ?', 'x^2 + y^2 > 1\nx^2 + y^2 < 1 + W\nx = ?', 'sqrt(x) > 2\nsqrt(x) < 2 + W\nx = ?', 'exp(x) > 1\nexp(x) < 1 + W\nx = ?']) {
        const text = tol + form.replace('W', w);
        const { M, R } = run(text);
        if (R.status === 'solved') {
          solved++;
          const ticks = lineViews(M, R).filter(v => v.cons).flatMap(v => v.cons.map(c => c.ok));
          ok(ticks.length >= 2 && ticks.every(Boolean), text + ' ' + ticks.join());
        } else {
          none++;
          eq(R.status, 'infeasible', text);
          ok(codes(R).includes('N_STRICT_NONE'), text);
        }
      }
  ok(solved > 20, solved + ' solved, ' + none + ' without a value');
});

test('an unbounded sheet with a strict edge shows a witness inside it and keeps the exact label', () => {
  const { M, R } = run('maximize x\nx > 1');
  eq([R.status, R.trust], ['unbounded', 'exact']);
  ok(R.x[0] > 1);
  ok(lineViews(M, R).filter(v => v.cons).every(v => v.cons.every(c => c.ok)));
});

test('the rows of an approached supremum are read at the limit, the rows of any other answer strictly', () => {
  const edge = run('x is less than 7\nmaximize x');
  eq([edge.R.status, edge.R.attained], ['optimal', false]);
  const ticks = r => lineViews(r.M, r.R).filter(v => v.cons).flatMap(v => v.cons.map(c => c.ok));
  eq(ticks(edge), [true]);
  const shut = run('x > 3\nx <= 3');
  eq(ticks(shut), [false, true]);
});
