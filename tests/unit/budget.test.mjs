import { test, eq, ok, throws } from '../lib/t.mjs';
import { Budget, PROGRESS_STEP, useBudget, withBudget, metering, charge } from '../../src/engine/budget.js';

test('budget: starts empty and charges accumulate', () => {
  const b = new Budget(100);
  eq(b.work, 0);
  eq(b.remaining, 100);
  eq(b.exhausted, false);
  eq(b.charge(30), true);
  eq(b.charge(20), true);
  eq(b.work, 50);
  eq(b.remaining, 50);
});

test('budget: the cap is hit when work reaches it, not one unit later', () => {
  const b = new Budget(10);
  eq(b.charge(9), true);
  eq(b.exhausted, false);
  eq(b.charge(1), false);
  eq(b.exhausted, true);
  eq(b.remaining, 0);
  eq(b.charge(5), false);
  eq(b.remaining, 0);
  eq(b.work, 15);
});

test('budget: a zero cap is exhausted from the start and an infinite cap never is', () => {
  eq(new Budget(0).exhausted, true);
  const b = new Budget();
  b.charge(1e300);
  eq(b.exhausted, false);
  eq(b.remaining, Infinity);
});

test('budget: bad caps and bad charges are refused', () => {
  throws(() => new Budget(-1), /cap/);
  throws(() => new Budget(NaN), /cap/);
  throws(() => new Budget('5'), /cap/);
  const b = new Budget(10);
  throws(() => b.charge(-1), /work/);
  throws(() => b.charge(NaN), /work/);
  throws(() => b.charge(Infinity), /work/);
  eq(b.work, 0);
});

test('budget: charging zero is allowed and changes nothing', () => {
  const b = new Budget(10);
  eq(b.charge(0), true);
  eq(b.work, 0);
});

test('budget: child cap is the smaller of its own cap and what the parent has left', () => {
  const p = new Budget(100);
  p.charge(70);
  eq(p.child(1000).cap, 30);
  eq(p.child(10).cap, 10);
  eq(p.child().cap, 30);
});

test('budget: child work is charged to the parent too, and the parent can end it', () => {
  const p = new Budget(100);
  const c = p.child(60);
  c.charge(25);
  eq(c.work, 25);
  eq(p.work, 25);
  const d = p.child(1000);
  d.charge(75);
  eq(p.exhausted, true);
  eq(c.exhausted, false);
  eq(p.child(10).cap, 0);
});

test('budget: the progress step is 2^22', () => {
  eq(PROGRESS_STEP, 2 ** 22);
});

test('budget: progress is reported once per crossing of a multiple of 2^22, with the work so far', () => {
  const seen = [];
  const b = new Budget(Infinity, w => seen.push(w));
  b.charge(PROGRESS_STEP - 1);
  eq(seen, []);
  b.charge(1);
  eq(seen, [PROGRESS_STEP]);
  b.charge(PROGRESS_STEP - 1);
  eq(seen, [PROGRESS_STEP]);
  b.charge(1);
  eq(seen, [PROGRESS_STEP, 2 * PROGRESS_STEP]);
});

test('budget: one large charge that crosses several multiples reports once', () => {
  const seen = [];
  const b = new Budget(Infinity, w => seen.push(w));
  b.charge(PROGRESS_STEP * 3 + 5);
  eq(seen, [PROGRESS_STEP * 3 + 5]);
  b.charge(10);
  eq(seen.length, 1);
});

test('budget: progress is deterministic for the same charges', () => {
  const run = () => {
    const seen = [];
    const b = new Budget(Infinity, w => seen.push(w));
    for (let i = 0; i < 2000; i++) b.charge(7919 + i);
    return seen;
  };
  const a = run();
  ok(a.length > 0);
  eq(run(), a);
});

test('budget: a child reports progress through the parent callback only', () => {
  const seen = [];
  const p = new Budget(Infinity, w => seen.push(w));
  const c = p.child();
  c.charge(PROGRESS_STEP);
  eq(seen, [PROGRESS_STEP]);
  eq(c.onProgress, null);
});

test('budget: active budget is swapped and restored by useBudget', () => {
  eq(metering(), false);
  const a = new Budget(100);
  const b = new Budget(100);
  eq(useBudget(a), null);
  eq(metering(), true);
  charge(5);
  eq(useBudget(b), a);
  charge(7);
  eq(useBudget(null), b);
  eq(metering(), false);
  charge(1000);
  eq(a.work, 5);
  eq(b.work, 7);
});

test('budget: withBudget restores the previous budget even when the callback throws', () => {
  const outer = new Budget(100);
  const inner = new Budget(100);
  useBudget(outer);
  throws(() => withBudget(inner, () => { charge(3); throw new Error('boom'); }), /boom/);
  charge(4);
  eq(inner.work, 3);
  eq(outer.work, 4);
  eq(withBudget(inner, () => 42), 42);
  useBudget(null);
});

test('budget: charge without an active budget is a no-op', () => {
  eq(metering(), false);
  charge(12345);
  eq(metering(), false);
});
