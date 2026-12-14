import { test, eq } from '../lib/t.mjs';
import { iv } from '../../src/engine/num/interval.js';
import { analyse } from '../../src/engine/classify/convexity.js';

const at = { s: [0, 0], line: 0 };
const num = v => ({ t: 'num', v, ...at });
const v = slot => ({ t: 'var', slot, ...at });
const bin = (t, a, b) => ({ t, a, b, ...at });
const call = (fn, ...args) => ({ t: 'call', fn, args, ...at });
const model = { unk: [0, 1], defs: new Map(), ints: [], cons: [], obj: null };
const kind = (node, box) => analyse(node, model, box).curv;

const x = v(0), y = v(1);
const free = [iv(-10, 10), iv(-10, 10)];
const sq = a => bin('pow', a, num(2));

test('a sum is convex only when both parts are known, whichever side is not', () => {
  const unknown = call('sin', x);
  eq(kind(unknown, free), 'unknown');
  eq(kind(bin('add', sq(x), unknown), free), 'unknown');
  eq(kind(bin('add', unknown, sq(x)), free), 'unknown');
  eq(kind(bin('sub', sq(x), unknown), free), 'unknown');
  eq(kind(bin('add', sq(x), sq(y)), free), 'convex');
  eq(kind(bin('add', sq(x), y), free), 'convex');
});

test('a power of an unknown at a base that starts exactly at zero is convex or concave by its exponent', () => {
  const box = [iv(0, 10), iv(0, 10)];
  eq(kind(bin('pow', x, num(1.5)), box), 'convex');
  eq(kind(bin('pow', x, num(3)), box), 'convex');
  eq(kind(bin('pow', x, num(0.5)), box), 'concave');
  eq(kind(bin('pow', x, num(1.5)), [iv(-1, 10), iv(0, 10)]), 'unknown');
  eq(kind(bin('pow', x, num(0.5)), [iv(-1, 10), iv(0, 10)]), 'unknown');
});
