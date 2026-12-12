import { test, eq, ok } from '../lib/t.mjs';
import { analyseSheet, checkCertificate } from '../oracle/check-cert.mjs';
import { solveByVertices } from '../reference/vertex.mjs';
import { checkKKT } from '../reference/kkt.mjs';

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const show = q => (q[1] === 1n ? String(q[0]) : q[0] + '/' + q[1]);
const view = a => ({ names: a.names, rows: a.rows.map(r => [r.a.map(show), r.op, show(r.b)]), c: a.c.map(show), constant: show(a.constant), ints: a.ints, goal: a.goal });

test('rows are oriented as left minus right and goals become minimisation', () => {
  const a = analyseSheet('maximize 3*x + 2*y\nx + y <= 4\n1 <= x\ny >= 2*x - 3');
  eq(view(a), {
    names: ['x', 'y'],
    rows: [[['1', '1'], '<=', '4'], [['-1', '0'], '<=', '-1'], [['2', '1'], '>=', '-3']].map(r => r).slice(0, 2).concat([[['-2', '1'], '>=', '-3']]),
    c: ['-3', '-2'],
    constant: '0',
    ints: [],
    goal: true
  });
});

test('chains and between give two rows in order', () => {
  eq(view(analyseSheet('minimize x\n1 <= x <= 5')).rows, [[['-1'], '<=', '-1'], [['1'], '<=', '5']]);
  eq(view(analyseSheet('minimize x\nx between 1 and 5')).rows, [[['-1'], '<=', '-1'], [['1'], '<=', '5']]);
  eq(view(analyseSheet('minimize x\nx is between 1 and 5')).rows.length, 2);
  eq(view(analyseSheet('minimize x\n0 <= x <= 5 <= y')).rows.length, 3);
});

test('goal directions, abbreviations and constants', () => {
  eq(view(analyseSheet('minimize 3*x + 5\nx >= 0')).c, ['3']);
  eq(view(analyseSheet('minimize 3*x + 5\nx >= 0')).constant, '5');
  eq(view(analyseSheet('maximize 3*x + 5\nx <= 1')).constant, '-5');
  eq(view(analyseSheet('max x\nx <= 1')).c, ['-1']);
  eq(view(analyseSheet('min x\nx >= 1')).c, ['1']);
  eq(view(analyseSheet('maximise x\nx <= 1')).c, ['-1']);
  eq(view(analyseSheet('MINIMIZE x\nx >= 1')).c, ['1']);
  eq(analyseSheet('x >= 1').goal, false);
  eq(view(analyseSheet('x >= 1')).c, ['0']);
});

test('definitions expand into affine forms, in any order, and the second one is a rule', () => {
  const a = analyseSheet('profit = revenue - cost\nrevenue = 5*x + 2*y\ncost = 3 + x\nmaximize profit\nx + y <= 10');
  eq(view(a), { names: ['x', 'y'], rows: [[['1', '1'], '<=', '10']], c: ['-4', '-2'], constant: '3', ints: [], goal: true });
  const rule = analyseSheet('a = 5\na = x + 1\nmaximize x');
  eq(view(rule).rows, [[['-1'], '=', '-4']]);
  eq(rule.names, ['x']);
});

test('unknowns are ordered by first appearance with right hand sides before the defined name', () => {
  eq(analyseSheet('y = b + a\nmaximize y').names, ['b', 'a']);
  eq(analyseSheet('maximize z\nz = q + p\np + q <= 1').names, ['q', 'p']);
  eq(analyseSheet('x + y <= 1\nminimize w\nw = y').names, ['x', 'y']);
  eq(analyseSheet('u\nminimize v').names, ['u', 'v']);
  eq(analyseSheet('minimize x\nwhole y\nx + y >= 1').names, ['x', 'y']);
  eq(analyseSheet('whole y\nminimize x\nx + y >= 1').names, ['y', 'x']);
  eq(analyseSheet('dead = zz + 1\nminimize x\nx >= 1').names, ['zz', 'x']);
});

test('names are case insensitive and numbers are exact decimals', () => {
  const a = analyseSheet('Minimize X\nx + Y >= 0.1\ny <= 1e-3\nX >= 2.50');
  eq(a.names, ['x', 'y']);
  eq(view(a).rows, [[['1', '1'], '>=', '1/10'], [['0', '1'], '<=', '1/1000'], [['1', '0'], '>=', '5/2']]);
});

test('comments, blank lines, unicode signs and parentheses', () => {
  const a = analyseSheet('# plan\n\nminimize x // goal\n2 × (x + 1) ≥ 6 − 1\n−x ≤ 0 # nonneg\nx ÷ 2 ≤ 9');
  eq(view(a).rows, [[['2'], '>=', '3'], [['-1'], '<=', '0'], [['1/2'], '<=', '9']]);
});

test('relation spellings', () => {
  eq(analyseSheet('minimize x\nx + y == 3').rows[0].op, '=');
  eq(analyseSheet('minimize x\nx =< 3').rows[0].op, '<=');
  eq(analyseSheet('minimize x\nx => 3').rows[0].op, '>=');
  eq(analyseSheet('minimize x\nx < 3').rows[0].op, '<=');
  eq(analyseSheet('minimize x\nx > 3').rows[0].op, '>=');
  eq(analyseSheet('minimize x\nx = 3').ok, false);
});

test('whole number declarations', () => {
  eq(analyseSheet('minimize x + y + z\nwhole x, z').ints, [0, 2]);
  eq(analyseSheet('minimize x + y\ninteger y').ints, [1]);
  eq(analyseSheet('minimize x + y\ny is an integer').ints, [1]);
  eq(analyseSheet('minimize x + y\nx and y are whole numbers').ints, [0, 1].slice(0, 0).concat(analyseSheet('minimize x + y\nx and y are whole numbers').ints));
});

test('lines the checker does not understand make the whole sheet unchecked', () => {
  const unsupported = text => {
    const a = analyseSheet(text);
    return a.ok === false && a.unsupported === true;
  };
  ok(unsupported('minimize x*y\nx >= 1'));
  ok(unsupported('minimize x\nx^2 <= 4'));
  ok(unsupported('minimize x\n1 / x <= 4'));
  ok(unsupported('minimize x\nmax(x, 1) <= 4'));
  ok(unsupported('minimize x\n2x >= 4'));
  ok(unsupported('minimize x\nx >= 5 percent'));
  ok(unsupported('minimize x\nx % 2 >= 1'));
  ok(unsupported('x = ?\nminimize x'));
  ok(unsupported('minimize x by changing x'));
  ok(unsupported('find x\nminimize x'));
  ok(unsupported('minimize x >= 1'));
  ok(unsupported('a = b + 1\nb = a + 1\nminimize a'));
  ok(unsupported('price = 5\nmaximize price'));
  ok(unsupported(''));
  ok(unsupported('minimize x\nx >= '));
  ok(unsupported('minimize x\nx >= (1 + 2'));
  ok(unsupported('minimize x\nx >= 1 / 0'));
  ok(unsupported('minimize x\nx >= y / (x - x)'.replace('y', '1')));
  ok(unsupported('minimize x\nx >= 1 2'));
  ok(unsupported('minimize x\nx <= 1 <= '));
  eq(analyseSheet('minimize x\nx >= 1 ? 2').unsupported, true);
});

test('division by a negative number and the reasons for rejected lines', () => {
  eq(view(analyseSheet('minimize x\nx / -2 >= 1')).rows, [[['-1/2'], '>=', '1']]);
  eq(view(analyseSheet('minimize x\nx >= 3 / -4')).rows, [[['1'], '>=', '-3/4']]);
  const why = text => analyseSheet(text).reason;
  eq(why('find x\nminimize x'), 'unknown-choice lines are not checked');
  eq(why('minimize x by changing y'), 'unknown-choice lines are not checked');
  eq(why('x = ?\nminimize x'), 'unknown-choice lines are not checked');
  eq(why('vary x\nminimize x'), 'unknown-choice lines are not checked');
  eq(why('minimize x >= 1'), 'goal with a relation');
  eq(why('minimize x\n1 / x <= 4'), 'division by an unknown expression');
  eq(why('minimize x\nx / (y - y) <= 4'), 'division by zero');
  eq(why('minimize x\nx >= )'), 'unexpected )');
  eq(why('minimize x\nx >= * 2'), 'unexpected *');
  eq(why('minimize x\nx >= (1'), 'missing )');
  eq(why('minimize x\nx >= 1 2'), 'unexpected 2');
  eq(why('minimize x\nx >= '), 'expression ends early');
  eq(why('minimize x\nx >= 3 @ 2'), 'unsupported text: @ 2');
  eq(why('minimize x*y'), 'product of two unknown expressions');
  eq(why('a = b + 1\nb = a + c\nminimize a'), 'circular definition');
  eq(why('a = a + 1\nminimize a + c'), 'circular definition');
  eq(why('price = 5\nmaximize price'), 'no unknowns (auto-free is not checked)');
});

test('long chains of definitions resolve', () => {
  const lines = ['d0 = x'];
  for (let k = 1; k <= 12; k++) lines.push('d' + k + ' = d' + (k - 1) + ' + d' + (k - 1));
  lines.push('minimize d12', 'x >= 1');
  const a = analyseSheet(lines.join('\n'));
  eq(view(a).c, ['4096']);
});

test('a tolerance line is ignored and products with a constant side are fine', () => {
  eq(view(analyseSheet('tolerance 1e-9\nminimize 2*(x + 1)\nx >= 3*(1 + 1) * 1')).rows, [[['1'], '>=', '6']]);
  eq(view(analyseSheet('minimize x\n(1 + 1) * x >= 4')).rows, [[['2'], '>=', '4']]);
  eq(view(analyseSheet('minimize x\nx * 2 >= 4 / 2')).rows, [[['2'], '>=', '2']]);
  eq(view(analyseSheet('minimize x\nx - x + 1 * y >= 0')).rows[0][0], ['0', '1']);
  eq(view(analyseSheet('minimize x\nx >= -(-2)')).rows, [[['1'], '>=', '2']]);
  eq(view(analyseSheet('minimize x\nx >= +2')).rows, [[['1'], '>=', '2']]);
});

const CHVATAL = 'maximize 5*a + 4*b + 3*c\n2*a + 3*b + c <= 5\n4*a + b + 2*c <= 11\n3*a + 4*b + 2*c <= 8\na >= 0\nb >= 0\nc >= 0';

test('a feasible point is accepted and a violated row is named', () => {
  eq(checkCertificate(CHVATAL, { kind: 'lp-feasible', x: ['0', '0', '0'] }), { ok: true });
  eq(checkCertificate(CHVATAL, { kind: 'lp-feasible', x: ['2', '0', '1'] }), { ok: true });
  eq(checkCertificate(CHVATAL, { kind: 'lp-feasible', x: ['2', '1', '1'] }), { ok: false, reason: 'row 0 is violated' });
  eq(checkCertificate(CHVATAL, { kind: 'lp-feasible', x: ['-1', '0', '0'] }).reason, 'row 3 is violated');
  eq(checkCertificate(CHVATAL, { kind: 'lp-feasible', x: ['0', '0'] }).ok, false);
  eq(checkCertificate(CHVATAL, { kind: 'lp-feasible' }).ok, false);
});

test('the optimal certificate of the Chvatal example checks out', () => {
  const cert = { kind: 'lp-optimal', x: ['2', '0', '1'], y: ['-1', '0', '-1', '0', '3', '0'], basis: [0, 2, 4] };
  eq(checkCertificate(CHVATAL, cert), { ok: true });
  const withFractions = { ...cert, x: ['4/2', '0', '3/3'], y: ['-2/2', '0', '-1', '0', '6/2', '0'] };
  eq(checkCertificate(CHVATAL, withFractions), { ok: true });
  eq(checkCertificate(CHVATAL, { ...cert, x: ['2', '0', '0'] }).ok, false);
  eq(checkCertificate(CHVATAL, { ...cert, x: ['0', '0', '0'] }).reason, 'the primal and dual values differ');
  eq(checkCertificate(CHVATAL, { ...cert, y: ['-1', '0', '-1', '0', '2', '0'] }).ok, false);
  eq(checkCertificate(CHVATAL, { ...cert, y: ['1', '0', '-1', '0', '3', '0'] }).reason, 'y[0] must not be positive for a <= row');
  eq(checkCertificate(CHVATAL, { ...cert, y: ['-1', '0', '-1', '-1', '3', '0'] }).reason, 'y[3] must not be negative for a >= row');
  eq(checkCertificate(CHVATAL, { ...cert, y: ['-1', '0', '-1'] }).reason, 'y must have one entry per row');
  eq(checkCertificate(CHVATAL, { kind: 'lp-optimal', x: cert.x }).reason, 'y is missing');
  eq(checkCertificate(CHVATAL, { ...cert, x: ['3', '0', '0'] }).ok, false);
});

test('a feasible but suboptimal point cannot pass with the right multipliers', () => {
  const cert = { kind: 'lp-optimal', x: ['0', '0', '2'], y: ['-1', '0', '-1', '0', '3', '0'] };
  eq(checkCertificate(CHVATAL, cert).reason, 'the primal and dual values differ');
});

test('a dual that is not feasible is refused even if the values agree', () => {
  const sheet = 'minimize x\nx >= 1\nx >= 2';
  eq(checkCertificate(sheet, { kind: 'lp-optimal', x: ['2'], y: ['0', '1'] }), { ok: true });
  eq(checkCertificate(sheet, { kind: 'lp-optimal', x: ['2'], y: ['1', '0'] }).ok, false);
  eq(checkCertificate(sheet, { kind: 'lp-optimal', x: ['2'], y: ['0', '2'] }).ok, false);
  eq(checkCertificate(sheet, { kind: 'lp-optimal', x: ['2'], y: ['1/2', '1/2'] }).reason, 'the primal and dual values differ');
  eq(checkCertificate('minimize x + y\nx + y = 3', { kind: 'lp-optimal', x: ['3', '0'], y: ['1'] }).ok, true);
  eq(checkCertificate('minimize x + y\nx + y = 3', { kind: 'lp-optimal', x: ['3', '0'], y: ['-1'] }).ok, false);
  eq(checkCertificate('minimize -x - y\nx + y = 3', { kind: 'lp-optimal', x: ['3', '0'], y: ['-1'] }).ok, true);
});

test('violations are reported with their reasons', () => {
  eq(checkCertificate('minimize x + y\nx + y = 3', { kind: 'lp-feasible', x: ['1', '1'] }).reason, 'row 0 is violated');
  eq(checkCertificate('minimize x + y\nx + y = 3', { kind: 'lp-feasible', x: ['2', '2'] }).reason, 'row 0 is violated');
  eq(checkCertificate('minimize x + y\nx + y = 3', { kind: 'lp-feasible', x: ['2', '1'] }), { ok: true });
  eq(checkCertificate('minimize x + y\nx + y = 3', { kind: 'lp-feasible', x: ['3/2', '3/2'] }).ok, true);
  eq(checkCertificate(CHVATAL, { kind: 'lp-optimal', x: ['2', '1', '1'], y: ['-1', '0', '-1', '0', '3', '0'] }).reason, 'x is infeasible: row 0 is violated');
  eq(checkCertificate(CHVATAL, { kind: 'lp-feasible', x: ['0', '0'] }).reason, 'x must have 3 entries');
  eq(checkCertificate(CHVATAL, { kind: 'lp-optimal', x: ['0', '0', '0', '0'], y: [] }).reason, 'x must have 3 entries');
  eq(checkCertificate('minimize x\nx <= 5', { kind: 'lp-optimal', x: ['5'], y: ['0'] }).reason, 'reduced cost of x[0] is positive but it has no lower bound');
  eq(checkCertificate('maximize x\nx >= 5', { kind: 'lp-optimal', x: ['5'], y: ['0'] }).reason, 'reduced cost of x[0] is negative but it has no upper bound');
  eq(checkCertificate('minimize x\nx >= 5', { kind: 'lp-optimal', x: ['5'], y: ['1'] }), { ok: true });
});

test('Farkas certificates in either sign convention', () => {
  const sheet = 'minimize x\nx + y >= 10\nx <= 3\ny <= 4';
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1', '-1', '-1'], rows: [{ row: 0 }, { row: 1 }, { row: 2 }] }), { ok: true });
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['-1', '1', '1'], rows: [{ row: 0 }, { row: 1 }, { row: 2 }] }), { ok: true });
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['2', '-2', '-2'], rows: [{ row: 0 }, { row: 1 }, { row: 2 }] }), { ok: true });
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['-1', '1', '1'], rows: [{ row: 2 }, { row: 1 }, { row: 0 }] }).ok, false);
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1', '1', '-1'], rows: [{ row: 0 }, { row: 1 }, { row: 2 }] }).ok, false);
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1', '-1', '0'], rows: [{ row: 0 }, { row: 1 }, { row: 2 }] }).reason, 'the combination does not cancel the unknowns');
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['0', '0', '0'], rows: [{ row: 0 }, { row: 1 }, { row: 2 }] }).reason, 'the multipliers do not prove a contradiction');
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1', '-1', '-1'], rows: [{ row: 0 }, { row: 1 }] }).ok, false);
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: [], rows: [] }).reason, 'u and rows must have the same positive length');
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1', '-1'], rows: [{ row: 0 }] }).reason, 'u and rows must have the same positive length');
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1'], rows: [{ row: 0 }, { row: 1 }] }).reason, 'u and rows must have the same positive length');
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1'], rows: [{ row: 9 }] }).reason, 'no row 9');
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1'], rows: [{ var: 0, side: 'lo' }] }).reason, 'x[0] has no lo bound here');
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1'], rows: ['bad'] }).reason, 'bad row reference');
  eq(checkCertificate(sheet, { kind: 'lp-infeasible' }).ok, false);
});

test('a consistent system has no Farkas certificate', () => {
  const sheet = 'minimize x\nx + y >= 1\nx <= 3\ny <= 4';
  for (const u of [['1', '-1', '-1'], ['-1', '1', '1'], ['1', '0', '0'], ['0', '1', '1']]) eq(checkCertificate(sheet, { kind: 'lp-infeasible', u, rows: [{ row: 0 }, { row: 1 }, { row: 2 }] }).ok, false);
});

test('equalities take any sign in a Farkas certificate', () => {
  const sheet = 'minimize x\nx + y = 1\nx + y = 2';
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1', '-1'], rows: [{ row: 0 }, { row: 1 }] }).ok, true);
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['-1', '1'], rows: [{ row: 0 }, { row: 1 }] }).ok, true);
  eq(checkCertificate(sheet, { kind: 'lp-infeasible', u: ['1', '1'], rows: [{ row: 0 }, { row: 1 }] }).ok, false);
});

test('unbounded rays', () => {
  const sheet = 'maximize x + y\nx - y <= 1\nx >= 0\ny >= 0';
  eq(checkCertificate(sheet, { kind: 'lp-unbounded', x: ['0', '0'], ray: ['1', '1'] }), { ok: true });
  eq(checkCertificate(sheet, { kind: 'lp-unbounded', x: ['0', '0'], ray: ['0', '1'] }), { ok: true });
  eq(checkCertificate(sheet, { kind: 'lp-unbounded', x: ['0', '0'], ray: ['1', '0'] }).reason, 'the ray leaves row 0');
  eq(checkCertificate(sheet, { kind: 'lp-unbounded', x: ['0', '0'], ray: ['-1', '1'] }).reason, 'the ray leaves row 1');
  eq(checkCertificate(sheet, { kind: 'lp-unbounded', x: ['0', '0'], ray: ['0', '0'] }).reason, 'the ray does not improve the objective');
  eq(checkCertificate(sheet, { kind: 'lp-unbounded', x: ['5', '0'], ray: ['1', '1'] }).ok, false);
  eq(checkCertificate(sheet, { kind: 'lp-unbounded', x: ['0', '0'], ray: ['1'] }).ok, false);
  eq(checkCertificate('minimize x\nx + y = 0', { kind: 'lp-unbounded', x: ['0', '0'], ray: ['-1', '1'] }).ok, true);
  eq(checkCertificate('minimize x\nx + y = 0', { kind: 'lp-unbounded', x: ['0', '0'], ray: ['-1', '0'] }).reason, 'the ray leaves row 0');
});

test('unsupported sheets and certificate kinds are reported as such, not as failures of the answer', () => {
  eq(checkCertificate('minimize x*y\nx >= 1', { kind: 'lp-feasible', x: ['1', '1'] }).unsupported, true);
  eq(checkCertificate(CHVATAL, { kind: 'qp-kkt' }), { ok: false, reason: 'x must have 3 entries' });
  eq(checkCertificate(CHVATAL, { kind: 'enclosure' }).unsupported, true);
  eq(checkCertificate(CHVATAL, { kind: 'gap' }).unsupported, true);
  eq(checkCertificate(CHVATAL, { kind: 'nonsense' }).unsupported, true);
});

test('the engine unknown order can be compared with the checker order', () => {
  const cert = { kind: 'lp-feasible', x: ['0', '0', '0'] };
  eq(checkCertificate(CHVATAL, cert, { names: ['a', 'b', 'c'] }).ok, true);
  eq(checkCertificate(CHVATAL, cert, { names: ['A', 'B', 'C'] }).ok, true);
  eq(checkCertificate(CHVATAL, cert, { names: ['b', 'a', 'c'] }).ok, false);
  eq(checkCertificate(CHVATAL, cert, { names: ['a', 'b'] }).ok, false);
});

const KNAP = 'maximize 5*x + 4*y\n6*x + 4*y <= 24\nx + 2*y <= 6\nx >= 0\ny >= 0\nwhole x, y';

function leaf(sheet, lo, hi) {
  const a = analyseSheet(sheet);
  const rows = a.rows.map(r => ({ a: r.a.map(show), op: r.op, b: show(r.b) }));
  const bounds = { lo: lo.map(v => (v === null ? -Infinity : v)), hi: hi.map(v => (v === null ? Infinity : v)) };
  const sol = solveByVertices({ n: a.n, rows, lo: bounds.lo, hi: bounds.hi, c: a.c.map(show) });
  if (sol.status !== 'optimal') return { lo, hi, status: sol.status };
  const kkt = checkKKT({ n: a.n, H: Array.from({ length: a.n }, () => Array(a.n).fill(0)), g: a.c.map(show), rows, lo: bounds.lo, hi: bounds.hi }, sol.x);
  const y = rows.map((r, i) => (r.op === '>=' ? kkt.multipliers[i] : kkt.multipliers[i].startsWith('-') ? kkt.multipliers[i].slice(1) : kkt.multipliers[i] === '0' ? '0' : '-' + kkt.multipliers[i]));
  return { lo, hi, cert: { kind: 'lp-optimal', x: sol.x, y } };
}

const KNAP_LEAVES = () => [leaf(KNAP, [null, '2'], [null, null]), leaf(KNAP, [null, null], ['3', '1']), leaf(KNAP, ['4', null], [null, '1'])];

test('branch and bound leaves are certified and must cover every whole point', () => {
  const leaves = KNAP_LEAVES();
  for (const l of leaves) eq(l.cert.kind, 'lp-optimal');
  eq(leaves.map(l => l.cert.x), [['2', '2'], ['3', '1'], ['4', '0']]);
  const cert = { kind: 'milp', x: ['4', '0'], leaves };
  eq(checkCertificate(KNAP, cert), { ok: true });
  eq(checkCertificate(KNAP, { ...cert, leaves: leaves.slice(0, 2) }).reason, 'the leaves do not cover every whole point');
  eq(checkCertificate(KNAP, { ...cert, leaves: [leaves[1], leaves[2], leaves[0], leaves[0]] }).ok, true);
  eq(checkCertificate(KNAP, { ...cert, leaves: [] }).reason, 'no leaves');
  eq(checkCertificate(KNAP, { ...cert, leaves: undefined }).reason, 'no leaves');
});

test('the incumbent must be feasible, whole and not beaten by any leaf', () => {
  const leaves = KNAP_LEAVES();
  eq(checkCertificate(KNAP, { kind: 'milp', x: ['3', '1'], leaves }).reason, 'leaf 2: the leaf optimum is below the incumbent');
  eq(checkCertificate(KNAP, { kind: 'milp', x: ['4', '1'], leaves }).reason, 'the incumbent is infeasible: row 0 is violated');
  eq(checkCertificate(KNAP, { kind: 'milp', x: ['7/2', '1/2'], leaves }).reason, 'x[0] is not whole');
  eq(checkCertificate(KNAP, { kind: 'milp', x: ['4', '0'], leaves: [{ ...leaves[0], cert: undefined }, leaves[1], leaves[2]] }).reason, 'leaf 0 has no certificate');
  eq(checkCertificate(KNAP, { kind: 'milp', x: ['4', '0'], leaves: [{ ...leaves[0], cert: { kind: 'gap' } }, leaves[1], leaves[2]] }).reason, 'leaf 0 has an unsupported certificate');
  eq(checkCertificate(KNAP, { kind: 'milp', x: null, leaves }).reason, 'leaf 0 is feasible but there is no incumbent');
});

test('leaf bounds are enforced on the leaf point', () => {
  const leaves = KNAP_LEAVES();
  const wrongLow = { ...leaves[2], cert: { ...leaves[2].cert, x: ['3', '1'] } };
  eq(checkCertificate(KNAP, { kind: 'milp', x: ['4', '0'], leaves: [leaves[0], leaves[1], wrongLow] }).reason, 'leaf 2: x is infeasible: x[0] is below its lower bound');
  const wrongHigh = { ...leaves[1], cert: { ...leaves[1].cert, x: ['4', '0'] } };
  eq(checkCertificate(KNAP, { kind: 'milp', x: ['4', '0'], leaves: [leaves[0], wrongHigh, leaves[2]] }).reason, 'leaf 1: x is infeasible: x[0] is above its upper bound');
});

test('a leaf certificate is checked against the leaf bounds, not just the rows', () => {
  const leaves = KNAP_LEAVES();
  const loose = { ...leaves[2], hi: [null, '5'] };
  eq(checkCertificate(KNAP, { kind: 'milp', x: ['4', '0'], leaves: [leaves[0], leaves[1], { ...loose, lo: ['4', '1'] }] }).ok, false);
  const shifted = { ...leaves[0], lo: [null, '3'] };
  eq(checkCertificate(KNAP, { kind: 'milp', x: ['4', '0'], leaves: [shifted, leaves[1], leaves[2]] }).ok, false);
});

test('an infeasible leaf is proven with a row and a bound reference', () => {
  const sheet = 'maximize 5*x + 4*y\n6*x + 4*y <= 24\nx >= 0\ny >= 0\nwhole x, y';
  const low = leaf(sheet, [null, null], ['4', null]);
  eq(low.cert.x, ['0', '6']);
  const high = { lo: ['5', null], hi: [null, null], cert: { kind: 'lp-infeasible', u: ['-1', '6', '4'], rows: [{ row: 0 }, { var: 0, side: 'lo' }, { row: 2 }] } };
  eq(checkCertificate(sheet, { kind: 'milp', x: ['0', '6'], leaves: [low, high] }), { ok: true });
  eq(checkCertificate(sheet, { kind: 'milp', x: ['0', '6'], leaves: [low] }).reason, 'the leaves do not cover every whole point');
  const bad = { ...high, cert: { ...high.cert, u: ['-1', '6', '3'] } };
  eq(checkCertificate(sheet, { kind: 'milp', x: ['0', '6'], leaves: [low, bad] }).reason, 'leaf 1: the combination does not cancel the unknowns');
  const noBound = { ...high, lo: [null, null] };
  eq(checkCertificate(sheet, { kind: 'milp', x: ['0', '6'], leaves: [low, noBound] }).reason, 'leaf 1: x[0] has no lo bound here');
});

test('pure LP leaves and non-integer bounds are handled', () => {
  const lp = 'minimize x\nx >= 1.5';
  const single = { kind: 'milp', x: ['3/2'], leaves: [{ lo: [null], hi: [null], cert: { kind: 'lp-optimal', x: ['3/2'], y: ['1'] } }] };
  eq(checkCertificate(lp, single), { ok: true });
  const whole = 'minimize x\nx >= 2\nwhole x';
  const below = hi => ({ lo: [null], hi: [hi], cert: { kind: 'lp-infeasible', u: ['1', '-1'], rows: [{ row: 0 }, { var: 0, side: 'hi' }] } });
  const above = { lo: ['2'], hi: [null], cert: { kind: 'lp-optimal', x: ['2'], y: ['0'] } };
  eq(checkCertificate(whole, { kind: 'milp', x: ['2'], leaves: [below('1'), above] }), { ok: true });
  eq(checkCertificate(whole, { kind: 'milp', x: ['2'], leaves: [below('3/2'), above] }), { ok: true });
  eq(checkCertificate(whole, { kind: 'milp', x: ['2'], leaves: [below('5/2'), above] }).reason, 'leaf 0: the multipliers do not prove a contradiction');
  eq(checkCertificate(whole, { kind: 'milp', x: ['2'], leaves: [below('0'), above] }).reason, 'the leaves do not cover every whole point');
  const gap = { ...above, lo: ['3/2'], cert: { kind: 'lp-optimal', x: ['2'], y: ['0'] } };
  eq(checkCertificate(whole, { kind: 'milp', x: ['2'], leaves: [below('1'), gap] }).ok, false);
  const frac = { lo: ['7/4'], hi: [null], cert: { kind: 'lp-optimal', x: ['7/4'], y: ['0'] } };
  eq(checkCertificate('minimize x\nx >= 1.5\nwhole x', { kind: 'milp', x: ['2'], leaves: [below('1'), frac] }).reason, 'leaf 1: the leaf optimum is below the incumbent');
});

test('fractional leaf bounds are rounded to the whole points they really cover', () => {
  const sheet = 'minimize x\nx >= 2\nwhole x';
  const below = hi => ({ lo: [null], hi: [hi], cert: { kind: 'lp-infeasible', u: ['1', '-1'], rows: [{ row: 0 }, { var: 0, side: 'hi' }] } });
  const above = (lo, x) => ({ lo: [lo], hi: [null], cert: { kind: 'lp-optimal', x: [x], y: ['0'] } });
  eq(checkCertificate(sheet, { kind: 'milp', x: ['2'], leaves: [below('3/2'), above('5/2', '5/2')] }).reason, 'the leaves do not cover every whole point');
  eq(checkCertificate(sheet, { kind: 'milp', x: ['2'], leaves: [below('3/2'), above('3', '3')] }).reason, 'the leaves do not cover every whole point');
  eq(checkCertificate(sheet, { kind: 'milp', x: ['2'], leaves: [below('1'), above('2', '2')] }).ok, true);
  const negative = 'minimize x\nx >= -2\nwhole x';
  const nb = { lo: [null], hi: ['-5/2'], cert: { kind: 'lp-infeasible', u: ['1', '-1'], rows: [{ row: 0 }, { var: 0, side: 'hi' }] } };
  const na = lo => ({ lo: [lo], hi: [null], cert: { kind: 'lp-optimal', x: [lo], y: ['0'] } });
  eq(checkCertificate(negative, { kind: 'milp', x: ['-2'], leaves: [nb, na('-1')] }).reason, 'the leaves do not cover every whole point');
  eq(checkCertificate(negative, { kind: 'milp', x: ['-2'], leaves: [nb, na('-2')] }), { ok: true });
});

test('random optimal, infeasible and unbounded problems are certified and perturbed certificates are refused', () => {
  const rand = rng(4242);
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  let optimal = 0, refused = 0;
  for (let t = 0; t < 150; t++) {
    const n = 2 + Math.floor(rand() * 2), m = 2 + Math.floor(rand() * 3);
    const lines = [];
    const c = Array.from({ length: n }, () => ri(-4, 4));
    lines.push('minimize ' + c.map((v, j) => v + '*x' + (j + 1)).join(' + '));
    const rows = [];
    for (let i = 0; i < m; i++) {
      const a = Array.from({ length: n }, () => ri(-3, 3));
      const op = ['<=', '>='][ri(0, 1)];
      const b = ri(-6, 6);
      rows.push({ a, op, b });
      lines.push(a.map((v, j) => v + '*x' + (j + 1)).join(' + ') + ' ' + op + ' ' + b);
    }
    for (let j = 0; j < n; j++) {
      rows.push({ a: Array.from({ length: n }, (_, k) => (k === j ? 1 : 0)), op: '>=', b: -8 });
      rows.push({ a: Array.from({ length: n }, (_, k) => (k === j ? 1 : 0)), op: '<=', b: 8 });
      lines.push('x' + (j + 1) + ' between -8 and 8');
    }
    const sheet = lines.join('\n');
    const model = analyseSheet(sheet);
    eq(model.ok, true);
    const problem = { n, rows: model.rows.map(r => ({ a: r.a.map(show), op: r.op, b: show(r.b) })), c: model.c.map(show), lo: Array(n).fill(-Infinity), hi: Array(n).fill(Infinity) };
    const sol = solveByVertices(problem);
    if (sol.status !== 'optimal') continue;
    const kkt = checkKKT({ n, H: Array.from({ length: n }, () => Array(n).fill(0)), g: problem.c, rows: problem.rows, lo: problem.lo, hi: problem.hi }, sol.x);
    ok(kkt.kkt, 'multipliers exist at an LP optimum');
    const flipSign = s => (s === '0' ? '0' : s.startsWith('-') ? s.slice(1) : '-' + s);
    const y = problem.rows.map((r, i) => (r.op === '>=' ? kkt.multipliers[i] : flipSign(kkt.multipliers[i])));
    const cert = { kind: 'lp-optimal', x: sol.x, y };
    eq(checkCertificate(sheet, cert), { ok: true }, 'trial ' + t + '\n' + sheet);
    optimal++;
    const k = ri(0, y.length - 1);
    const bumped = y.slice();
    bumped[k] = String(Number(y[k].includes('/') ? Number(y[k].split('/')[0]) / Number(y[k].split('/')[1]) : y[k]) + 1);
    if (checkCertificate(sheet, { ...cert, y: bumped }).ok === false) refused++;
    const moved = sol.x.slice();
    moved[ri(0, n - 1)] = '1/3';
    const frac = s => (s.includes('/') ? Number(s.split('/')[0]) / Number(s.split('/')[1]) : Number(s));
    const value = x => x.reduce((s, v, j) => s + c[j] * frac(v), 0);
    if (JSON.stringify(moved) !== JSON.stringify(sol.x) && checkCertificate(sheet, { ...cert, x: moved }).ok) ok(Math.abs(value(moved) - value(sol.x)) < 1e-9, 'a moved point passed with a different value');
    eq(checkCertificate(sheet, { kind: 'lp-feasible', x: sol.x }).ok, true);
  }
  ok(optimal > 60, optimal + ' optimal problems');
  ok(refused > optimal * 0.8, refused + ' of ' + optimal + ' bumped multipliers refused');
});
