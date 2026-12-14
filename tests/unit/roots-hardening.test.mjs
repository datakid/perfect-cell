import { test, eq, ok } from '../lib/t.mjs';
import { iv } from '../../src/engine/num/interval.js';
import { compileIntervalSystem } from '../../src/engine/eval/interval.js';
import { isolateRoots } from '../../src/engine/solvers/krawczyk.js';

const at = { s: [0, 0], line: 0 };
const v = slot => ({ t: 'var', slot, ...at });
const call = (fn, ...args) => ({ t: 'call', fn, args, ...at });
const system = compileIntervalSystem([call('sin', v(0))], { unk: [0], defs: new Map() });
const box = [iv(-10.3, 9.7)];

const limited = (units, report) => {
  let left = units;
  return isolateRoots(system, box, { spend: n => (left -= n) >= 0, report });
};

const hull = group => ({ lo: Math.min(...group.map(b => b[0].lo)), hi: Math.max(...group.map(b => b[0].hi)) });

test('the unresolved boxes are reported in order of position and merged in equal groups when there are too many', () => {
  let units = 0, whole = null;
  for (units = 40; units < 400; units += 7) {
    const r = limited(units, 1000);
    if (r.unresolved.length >= 4 && r.unresolved.length % 2 === 0) { whole = r; break; }
  }
  ok(whole, 'no budget gave an even number of unresolved boxes');
  const n = whole.unresolved.length, ordered = whole.unresolved.slice().sort((a, b) => a[0].lo - b[0].lo || a[0].hi - b[0].hi);
  const merged = limited(units, n / 2);
  eq(merged.unresolved.length, n / 2);
  for (let k = 0; k < n / 2; k++) {
    const want = hull([ordered[2 * k], ordered[2 * k + 1]]), got = merged.unresolved[k][0];
    eq([got.lo, got.hi], [want.lo, want.hi], 'group ' + k);
  }
  const kept = limited(units, n);
  eq(kept.unresolved.length, n);
});

test('merging unresolved boxes never drops one: every box is inside a reported hull', () => {
  for (const units of [60, 90, 130, 200]) {
    const whole = limited(units, 1000), few = limited(units, 3);
    ok(few.unresolved.length <= 3);
    for (const b of whole.unresolved) ok(few.unresolved.some(h => h[0].lo <= b[0].lo && b[0].hi <= h[0].hi), 'a box is outside the hulls at ' + units);
  }
});

import { point, ivSub, ivMul, ivPowInt } from '../../src/engine/num/interval.js';
import { classifyBox } from '../../src/engine/solvers/krawczyk.js';

const oneD = (lo, hi, c) => {
  const X = iv(lo, hi);
  return [[X], [c], [ivSub(ivPowInt(point(c), 2), point(2))], [[ivMul(point(2), X)]], [[1 / (2 * c)]]];
};

test('a centre exactly on either end of the box is a valid centre', () => {
  eq(classifyBox(...oneD(1.3, 1.5, 1.3)), 'unique');
  eq(classifyBox(...oneD(1.3, 1.5, 1.5)) === 'excluded', false);
  eq(classifyBox(...oneD(1.3, 1.5, 1.4)), 'unique');
  eq(classifyBox(...oneD(1.3, 1.5, 1.2999)), 'unresolved');
  eq(classifyBox(...oneD(1.3, 1.5, 1.5001)), 'unresolved');
});
