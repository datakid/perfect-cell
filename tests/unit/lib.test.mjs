import { test, eq, near, ok, throws, bits, count, run } from '../lib/t.mjs';

test('eq accepts equal primitives, arrays and objects', () => {
  eq(1, 1);
  eq([1, [2, 3]], [1, [2, 3]]);
  eq({ a: 1, b: { c: 'x' } }, { b: { c: 'x' }, a: 1 });
  eq(new Map([[1, 'a']]), new Map([[1, 'a']]));
  eq(new Set([1, 2]), new Set([2, 1]));
  eq(new Float64Array([1, 2]), new Float64Array([1, 2]));
});

test('eq uses Object.is for numbers', () => {
  eq(NaN, NaN);
  throws(() => eq(0, -0), /expected/);
  throws(() => eq(1, 2), /expected 2 but got 1/);
});

test('eq rejects structural differences', () => {
  throws(() => eq([1, 2], [1, 2, 3]));
  throws(() => eq({ a: 1 }, { a: 1, b: undefined }));
  throws(() => eq([1], { 0: 1 }));
  throws(() => eq(new Map([[1, 'a']]), new Map([[1, 'b']])));
  throws(() => eq(null, {}));
});

test('near is relative above one and absolute below', () => {
  near(1000.0001, 1000, 1e-6);
  near(0.0000005, 0, 1e-6);
  near(Infinity, Infinity, 1e-9);
  throws(() => near(1001, 1000, 1e-6));
  throws(() => near(0.01, 0, 1e-6));
});

test('ok and throws report their messages', () => {
  ok(true);
  throws(() => ok(false, 'because'), /because/);
  throws(() => throws(() => {}, /x/), /expected a throw/);
  throws(() => throws(() => { throw new Error('boom'); }, 'bang'), /threw "boom"/);
  eq(throws(() => { throw new Error('boom'); }, 'boom').message, 'boom');
});

test('bits compares every element with Object.is', () => {
  bits([1, NaN, 3], [1, NaN, 3]);
  throws(() => bits([0], [-0]), /element 0 differs/);
  throws(() => bits([1], [1, 2]), /lengths differ/);
});

test('test() validates its arguments and count() sees registrations', () => {
  const before = count();
  throws(() => test(1, () => {}), /test\(name, fn\)/);
  throws(() => test('x', 3), /test\(name, fn\)/);
  eq(count(), before);
});

test('run() executes only registered tests, counts failures and empties the registry', async () => {
  test('inner pass', () => {});
  test('inner fail', () => { throw new Error('nope'); });
  const write = process.stdout.write;
  let out;
  process.stdout.write = () => true;
  try {
    out = await run();
  } finally {
    process.stdout.write = write;
  }
  eq(out.pass, 1);
  eq(out.fail, 1);
  eq(out.failures.map(f => f.name), ['inner fail']);
  eq(out.failures[0].message, 'nope');
  eq(count(), 0);
});
