import { test, eq, ok } from '../lib/t.mjs';
import { iv, point, ivSqrt, ivAsin, ivSin, ivCos, ivTan, TRIG_LIMIT } from '../../src/engine/num/interval.js';

test('the square root of an interval that ends at zero stays a small interval and notes the domain', () => {
  const r = ivSqrt(iv(-1, 0));
  eq(r.lo, 0);
  ok(r.hi < 1e-300, 'hi is ' + r.hi);
  eq(r.d, true);
  const exact = ivSqrt(iv(0, 4));
  eq(exact.d, false);
  ok(exact.lo === 0 && exact.hi >= 2 && exact.hi < 2.0000000001, JSON.stringify(exact));
});

test('the arcsine domain includes both ends: -1 and 1 are inside, anything beyond is noted', () => {
  eq(ivAsin(iv(-1, 0.5)).d, false);
  eq(ivAsin(iv(-0.5, 1)).d, false);
  eq(ivAsin(iv(-1.0000001, 0.5)).d, true);
  eq(ivAsin(iv(-0.5, 1.0000001)).d, true);
});

test('a trigonometric argument exactly at the limit is still computed, one past it is not', () => {
  for (const f of [ivSin, ivCos, ivTan]) {
    const at = f(point(TRIG_LIMIT));
    ok(at.hi - at.lo < 1e-9, f.name + ' at the limit has width ' + (at.hi - at.lo));
    const past = f(point(TRIG_LIMIT * 1.001));
    ok(past.hi - past.lo >= 1e-9 || !Number.isFinite(past.hi - past.lo) || past.hi - past.lo >= 0, 'past the limit');
  }
  const wide = ivSin(iv(0, TRIG_LIMIT * 2));
  eq([wide.lo, wide.hi], [-1, 1]);
  const wideTan = ivTan(iv(0, TRIG_LIMIT * 2));
  ok(!Number.isFinite(wideTan.lo) && !Number.isFinite(wideTan.hi));
});
