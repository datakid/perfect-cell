import { test, eq, ok, throws } from '../lib/t.mjs';
import { bruteForce, linearRows, dot } from '../reference/brute.mjs';

test('brute: solves the Pack the van sheet with its unique optimum', () => {
  const rows = [{ a: [9, 13, 4], op: '<=', b: 40 }];
  const r = bruteForce({ lo: [0, 0, 0], hi: [4, 2, 6], sense: 'max', objective: x => dot([70, 110, 28], x), feasible: linearRows(rows) });
  eq(r.feasible, true);
  eq(r.count, 5 * 3 * 7);
  eq(r.value, 320);
  eq(r.points, [[3, 1, 0]]);
});

test('brute: reports every tied optimum', () => {
  const r = bruteForce({ lo: [0, 0], hi: [3, 3], sense: 'max', objective: x => x[0] + x[1], feasible: x => x[0] + x[1] <= 3 });
  eq(r.value, 3);
  eq(r.points.length, 4);
});

test('brute: minimises and treats float noise as ties', () => {
  const r = bruteForce({ lo: [-3, -3], hi: [3, 3], sense: 'max', objective: x => x[0] * x[1] + 0.3 * x[0], feasible: x => x[0] * x[0] + x[1] * x[1] <= 10.5 });
  eq(r.points, [[2, 2]]);
  ok(Math.abs(r.value - 4.6) < 1e-12);
  const m = bruteForce({ lo: [0, 0], hi: [10, 10], sense: 'min', objective: x => 3 * x[0] + 2 * x[1], feasible: x => x[0] + x[1] >= 4.5 });
  eq(m.value, 10);
  eq(m.points, [[0, 5]]);
});

test('brute: detects infeasibility and supports pure feasibility search', () => {
  const none = bruteForce({ lo: [0], hi: [5], sense: 'max', objective: x => x[0], feasible: x => 2 * x[0] === 7 });
  eq(none.feasible, false);
  eq(none.value, null);
  eq(none.points, []);
  const any = bruteForce({ lo: [0], hi: [5], feasible: x => x[0] === 2 });
  eq(any.feasible, true);
  eq(any.points, [[2]]);
  eq(any.feasibleCount, 1);
});

test('brute: rejects bad bounds and oversized searches', () => {
  throws(() => bruteForce({ lo: [0.5], hi: [3] }), /bad bounds/);
  throws(() => bruteForce({ lo: [3], hi: [0] }), /bad bounds/);
  throws(() => bruteForce({ lo: [0, 0, 0, 0], hi: [100, 100, 100, 100], sense: 'max', objective: () => 0 }), /more than/);
});

test('brute: linearRows honours each operator with a tolerance', () => {
  const f = linearRows([{ a: [1, 1], op: '<=', b: 4 }, { a: [1, 0], op: '>=', b: 1 }, { a: [0, 1], op: '=', b: 2 }]);
  ok(f([1, 2]));
  ok(f([2, 2]));
  ok(!f([3, 2]));
  ok(!f([0, 2]));
  ok(!f([1, 3]));
  ok(linearRows([{ a: [0.1, 0.2], op: '=', b: 0.3 }])([1, 1]));
});
