import { test, eq, ok, near } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews, plotData } from '../../src/engine/view.js';

const views = text => {
  const M = build(text);
  const R = solve(M);
  return [lineViews(M, R), M, R];
};

test('lineViews: values of definitions and bare expressions', () => {
  const [v] = views('a = 2\nb = a * 3\nb + 1');
  eq(v, [{ k: 'def', value: 2 }, { k: 'def', value: 6 }, { k: 'val', value: 7 }]);
});

test('lineViews: declarations carry their tag', () => {
  const [v] = views('x is whole\nx + y <= 10.5\nmaximize x + y');
  eq(v[0], { k: 'decl', tag: 'whole' });
});

test('lineViews: the goal shows its value and its direction, and a replaced goal is marked superseded', () => {
  const [up] = views('x + y <= 10\nx >= 2\nmaximize x + 2*y');
  eq(up[2], { k: 'obj', value: 18, dir: 1 });
  const [down] = views('minimize x + y\nx >= 3\ny >= 2');
  eq(down[0], { k: 'obj', value: 5, dir: -1 });
  const [two] = views('maximize x\nx <= 4\nminimize x');
  eq([two[0].k, two[0].superseded, two[0].value], ['obj', true, undefined]);
  eq([two[2].k, two[2].dir], ['obj', -1]);
});

test('lineViews: rules carry both sides, the operator, whether they hold and whether they are tight', () => {
  const [v] = views('x + y <= 10\nx >= 2\nmaximize x + 2*y');
  eq(v[0].cons, [{ l: 10, r: 10, op: '<', ok: true, tight: true }]);
  eq(v[1].cons, [{ l: 2, r: 2, op: '>', ok: true, tight: true }]);
  const [loose] = views('maximize x\nx <= 4\nminimize x');
  eq(loose[1].cons, [{ l: 0, r: 4, op: '<', ok: true, tight: false }]);
  const [eqRule] = views('x^2 = 4');
  eq(eqRule[0].cons, [{ l: 4, r: 4, op: '=', ok: true, tight: false }]);
  const [broken] = views('x > 3\nx < 2');
  eq(broken.map(l => l.cons[0].ok), [false, false]);
});

test('lineViews: a rule is tight when the gap, in the rule\'s own scale, is under a millionth, and not otherwise', () => {
  const [near1] = views('x >= 5.0000003\nx <= 5.0000005\nminimize x');
  eq([near1[0].cons[0].tight, near1[1].cons[0].tight], [true, true]);
  const [far] = views('x >= 5\nx <= 5.0002\nminimize x');
  eq([far[0].cons[0].tight, far[1].cons[0].tight], [true, false]);
  const [scaled] = views('1000*x <= 5000.5\nx >= 5.0004999\nminimize x');
  eq(scaled[0].cons[0].tight, true);
  const [fixed] = views('a = 3\na <= 3');
  eq(fixed[1].cons[0].tight, false);
});

test('lineViews: the old value of an unknown is shown only when it differs by more than a billionth of its size', () => {
  eq(views('price = 12\nprice <= 12.000000005\nmaximize price by changing price')[0][0].was, undefined);
  eq(views('price = 12\nprice <= 12.01\nmaximize price by changing price')[0][0].was, 12);
});

test('lineViews: a rule on one line with several parts gets one entry per part', () => {
  const [v] = views('0 <= x <= 5\nmaximize x');
  eq(v[0].cons.length, 2);
  eq(v[0].cons.map(c => c.op), ['<', '<']);
});

test('lineViews: unknowns show as an arrow when the answer is good, with the old value only when it moved', () => {
  const [v] = views('# demo\nprice = 12\ncost = 4.50\nunits = 1000 - 60 * price\nprofit = (price - cost) * units\n\nmaximize profit by changing price');
  eq(v[1].k, 'unk');
  eq([v[1].shown, v[1].was], ['arrow', 12]);
  near(v[1].value, 10.5833333, 1e-6);
  const [same] = views('price = 12\nmaximize 3 - (price - 12)^2 by changing price');
  eq(same[0].was, undefined);
});

test('lineViews: unknowns are unknown when nothing pins them, and approximate when the answer is not good', () => {
  const [free] = views('x = ?');
  eq(free, [{ k: 'unk', shown: 'unknown' }]);
  const [bad, M, R] = views('price = 12\nmaximize price\nprice <= 5\nprice >= 9');
  eq(R.status, 'infeasible');
  eq(bad[0].shown, 'approx');
  ok(M.unk.length === 1);
});

test('lineViews: a warning on a line is attached to that line only', () => {
  const [v] = views('price = 10\npirce^2 = 4');
  eq(v[1].diag.code, 'W_NAME_USED_ONCE');
  const [clean] = views('a = 2\nb = a * 3\nb + 1');
  ok(clean.every(l => l.diag === undefined));
  const [replaced] = views('maximize x\nx <= 4\nminimize x');
  eq([replaced[0].diag.code, replaced[1].diag, replaced[2].diag], ['W_GOAL_SUPERSEDED', undefined, undefined]);
});

test('lineViews: only warnings are attached, and only to their own line', () => {
  const [info] = views('x > 3\nmaximize -x');
  eq([info[0].diag, info[1].diag], [undefined, undefined]);
  const [late] = views('total = 1\nb = total\ntotla^2 = 4');
  eq([late[0].diag, late[1].diag, late[2].diag.code], [undefined, undefined, 'W_NAME_USED_ONCE']);
});

test('lineViews: rows without a result keep their kind', () => {
  const M = build('# note\nx = 1');
  const v = lineViews(M, solve(M));
  eq(v[0], { k: 'none' });
  const E = build('x + y = ?\nx <= 3');
  eq(lineViews(E, solve(E))[0], { k: 'err' });
});

const plotOf = (text, pv = 0) => {
  const M = build(text);
  const R = solve(M);
  return [plotData(M, R, pv), M, R];
};

test('plotData: the curve has 97 points across the domain, centred on the answer when there is only one', () => {
  const [p, M, R] = plotOf('# demo\nprice = 12\ncost = 4.50\nunits = 1000 - 60 * price\nprofit = (price - cost) * units\n\nmaximize profit by changing price');
  eq([p.var, p.name, p.what, p.label], [0, 'price', 'profit', 'profit as price moves']);
  eq(p.points.length, 97);
  eq([p.points[0].x, p.points[96].x], p.domain);
  const half = Math.max(0.9 * Math.abs(p.x0), 1);
  near(p.x0 - p.domain[0], half, 1e-9);
  near(p.domain[1] - p.x0, half, 1e-9);
  eq(p.x0, R.x[0]);
  near(p.y0, R.f, 1e-9);
  eq(p.alts, []);
  ok(p.points.every(q => Number.isFinite(q.y) && q.ok));
  eq(M.unk.length, 1);
});

test('plotData: the quantity plotted is the goal, the single equation, or the total miss', () => {
  eq(plotOf('x^2 = 4')[0].what, 'left − right');
  eq(plotOf('x > 3\nx < 2')[0].what, 'total miss');
  eq(plotOf('maximize x\nx <= 4')[0].what, 'x');
});

test('plotData: where a rule breaks the point is marked not ok, and only when there is a goal', () => {
  const [p] = plotOf('maximize x\nx <= 4');
  ok(p.points.some(q => !q.ok) && p.points.some(q => q.ok));
  ok(p.points.filter(q => q.x <= 4).every(q => q.ok));
  ok(p.points.filter(q => q.x > 4).every(q => !q.ok));
  const [eqOnly] = plotOf('x^2 = 4');
  ok(eqOnly.points.every(q => q.ok));
});

test('plotData: other answers that also work are listed with their height and widen the domain', () => {
  const [p, M, R] = plotOf('x^2 = 4');
  ok(R.alts.length >= 1);
  eq(p.alts.length, R.alts.length);
  eq(p.alts[0].x, R.alts[0].x[0]);
  ok(Math.abs(p.alts[0].y) < 1e-6);
  const lo = Math.min(p.x0, ...p.alts.map(a => a.x));
  const hi = Math.max(p.x0, ...p.alts.map(a => a.x));
  ok(p.domain[0] < lo && p.domain[1] > hi);
  near(p.domain[0], lo - Math.max((hi - lo) * 0.6, Math.abs(p.x0) * 0.9, 1), 1e-9);
  eq(M.unk.length, 1);
});

test('plotData: the domain is at least one either side of the answer, even at zero', () => {
  const [p] = plotOf('x + y = 0\nx - y = 0');
  eq(p.x0, 0);
  eq(p.domain, [-1, 1]);
});

test('plotData: without a goal the curve is the total miss, the length of the vector of broken rules', () => {
  const [p, M] = plotOf('x > 3\nx < 2');
  const [a, b] = M.cons.map(c => c.s);
  const miss = x => Math.hypot(Math.max(0, (3 - x) * a), Math.max(0, (x - 2) * b));
  near(p.y0, miss(p.x0), 1e-9);
  for (const q of p.points) near(q.y, miss(q.x), 1e-9);
});

test('plotData: the variable asked for is used, clamped to the last unknown', () => {
  const text = 'x + y = 10\nx - y = 2';
  eq(plotOf(text, 0)[0].name, 'x');
  eq(plotOf(text, 1)[0].name, 'y');
  eq(plotOf(text, 7)[0].name, 'y');
  eq(plotOf(text, 1)[0].var, 1);
});

test('plotData: nothing to plot without unknowns or for statuses that have no point', () => {
  eq(plotOf('a = 2\nb = a * 3')[0], null);
  eq(plotOf('maximize x')[0], null);
  eq(plotOf('x = ?')[0], null);
});

test('plotData: a curve that is not finite at fewer than two places is not drawn', () => {
  eq(plotOf('maximize 1/0 * x')[0], null);
});

test('plotData: the answer marker height equals the curve height at the answer', () => {
  const [p] = plotOf('x + y = 10\nx - y = 2\nminimize x*x + y*y');
  near(p.y0, 52, 1e-6);
  const nearest = p.points.reduce((best, q) => (Math.abs(q.x - p.x0) < Math.abs(best.x - p.x0) ? q : best));
  ok(Math.abs(nearest.x - p.x0) <= (p.domain[1] - p.domain[0]) / 96);
});

const fakeRule = (l, r, op = '<', s = 1) => ({ l: () => l, r: () => r, op, s });
const fakeModel = (out, extra = {}) => ({ out, unk: [0], uset: new Set([0]), obj: null, cons: [], diagnostics: [], holds: () => true, names: ['x'], run: z => z.slice(), ...extra });

test('lineViews: a rule is tight only when its gap, scaled, is below 1e-6, and never an equality or a sheet without unknowns', () => {
  const gap = (g, extra = {}) => lineViews(fakeModel([{ k: 'con', cons: [fakeRule(g, 0)] }], extra), { status: 'solved', E: [0] })[0].cons[0].tight;
  eq(gap(5e-7), true);
  eq(gap(1e-6), false);
  eq(gap(2e-6), false);
  eq(gap(5e-7, { unk: [] }), false);
  const scaled = lineViews(fakeModel([{ k: 'con', cons: [fakeRule(5e-7, 0, '<', 4)] }]), { status: 'solved', E: [0] })[0].cons[0].tight;
  eq(scaled, false);
  const equality = lineViews(fakeModel([{ k: 'con', cons: [fakeRule(0, 0, '=')] }]), { status: 'solved', E: [0] })[0].cons[0].tight;
  eq(equality, false);
});

test('lineViews: the previous value is shown only when it moved by more than 1e-9 of the value plus one', () => {
  const was = (previous, value = 1) => lineViews(fakeModel([{ k: 'unk', slot: 0, was: previous }]), { status: 'solved', E: [value] })[0].was;
  eq(was(1 + 3e-9), 1 + 3e-9);
  eq(was(1 + 1.5e-9), undefined);
  eq(was(null), undefined);
  eq(was(1e9 + 1, 1e9), undefined);
  eq(was(1e9 + 5, 1e9), 1e9 + 5);
});

test('lineViews: an unknown that is in no rule is shown as unknown unless the sheet is solved, and in a free sheet always', () => {
  const shown = (status, uset) => lineViews(fakeModel([{ k: 'unk', slot: 0 }], { uset }), { status, E: [2] })[0].shown;
  eq(shown('solved', new Set([0])), 'arrow');
  eq(shown('infeasible', new Set([0])), 'approx');
  eq(shown('infeasible', new Set()), 'unknown');
  eq(shown('solved', new Set()), 'arrow');
  eq(shown('free', new Set([0])), 'unknown');
});

const plotModel = (f, extra = {}) => fakeModel([], { obj: { f, label: 'g', sign: 1, line: 0 }, ...extra });

test('plotData: a curve with a single finite point is not drawn, and two are', () => {
  const only = plotModel(E => (E[0] === 0 ? 1 : NaN));
  eq(plotData(only, { status: 'solved', x: [0], E: [0], alts: [] }, 0), null);
  const two = plotModel(E => (Math.abs(E[0]) <= 0.03 ? 1 : NaN));
  const drawn = plotData(two, { status: 'solved', x: [0], E: [0], alts: [] }, 0);
  eq(drawn.points.filter(p => Number.isFinite(p.y)).length, 3);
});

test('plotData: the height of the marked solution and of every other answer is the measure at that answer', () => {
  const M = plotModel(E => E[0] * 2);
  const p = plotData(M, { status: 'solved', x: [1], E: [100], alts: [{ x: [3] }, { x: [-2] }] }, 0);
  eq(p.y0, 200);
  eq(p.alts, [{ x: 3, y: 6 }, { x: -2, y: -4 }]);
  eq(p.x0, 1);
});

test('plotData: no unknowns, or a status that has no curve, gives nothing', () => {
  const M = plotModel(E => 1, { unk: [] });
  eq(plotData(M, { status: 'solved', x: [], E: [], alts: [] }, 0), null);
  eq(plotData(plotModel(E => 1), { status: 'unbounded', x: [0], E: [0], alts: [] }, 0), null);
});
