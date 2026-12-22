import { test, eq, ok } from '../lib/t.mjs';
import { milp, nodeKey } from '../../src/engine/solvers/milp.js';

test('milp keeps each node it solves under its tightest bounds', () => {
  const R = { nodes: 0, notes: [] };
  const best = milp({ A: [[2, 2], [1, 0], [0, 1]], ops: ['<', '>', '>'], b: [7, 0, 0], c: [-1, -1] }, [0, 1], R);
  eq(best.status, 'optimal');
  ok(R.seen.has(nodeKey([null, null], [null, null])), 'root');
  for (const [key, node] of R.seen) {
    const lo = [null, null];
    const hi = [null, null];
    for (const [u, op, v] of node.ex) {
      const j = u.indexOf(1);
      if (op === '>') lo[j] = Math.max(lo[j] ?? v, v);
      else hi[j] = Math.min(hi[j] ?? v, v);
    }
    eq(nodeKey(lo, hi), key);
  }
  ok(R.seen.size > 1, 'children');
});
