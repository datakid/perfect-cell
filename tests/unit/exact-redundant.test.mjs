import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const at = (text, names) => {
  const M = build(text), R = solve(M);
  return { status: R.status, trust: R.trust, values: names.map(n => R.E[M.names.indexOf(n)]) };
};

test('rules that repeat each other still give the exact answer', () => {
  eq(at('x + y = 2\n2*x + 2*y = 4\nx >= 0\ny >= 0\nminimize x', ['x', 'y']), { status: 'optimal', trust: 'exact', values: [0, 2] });
  eq(at('x + y = 2\n2*x + 2*y = 4\n3*x + 3*y = 6\nx >= 0\ny >= 0\nmaximize 2*x + y', ['x', 'y']), { status: 'optimal', trust: 'exact', values: [2, 0] });
  eq(at('x + y >= 1\nx + y = 1\nx - y = 0\n2*x = 1', ['x', 'y']), { status: 'solved', trust: 'exact', values: [0.5, 0.5] });
});

test('rules that contradict through a repeated one are infeasible with an exact proof', () => {
  const r = at('x + y = 2\n2*x + 2*y = 5\nx >= 0\ny >= 0', ['x']);
  eq([r.status, r.trust], ['infeasible', 'exact']);
});
