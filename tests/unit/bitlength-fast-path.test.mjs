import { test, eq } from '../lib/t.mjs';
import { bitLength } from '../../src/engine/num/rational.js';

const viaBinary = x => {
  const m = x < 0n ? -x : x;
  return m === 0n ? 0 : m.toString(2).length;
};

const edges = [];
for (const e of [0, 1, 2, 3, 7, 8, 15, 16, 30, 31, 32, 33, 52, 53, 54, 63, 64, 65, 100, 1000]) {
  const p = 1n << BigInt(e);
  edges.push(p - 1n, p, p + 1n);
}

test('bitLength: every power-of-two edge agrees with the binary string length', () => {
  for (const v of edges) {
    if (v < 0n) continue;
    eq(bitLength(v), viaBinary(v), String(v));
    eq(bitLength(-v), viaBinary(v), '-' + v);
  }
});

test('bitLength: the 2^32 and 2^53 seams', () => {
  eq(bitLength(4294967295n), 32);
  eq(bitLength(4294967296n), 33);
  eq(bitLength(9007199254740991n), 53);
  eq(bitLength(9007199254740992n), 54);
  eq(bitLength(9007199254740993n), 54);
  eq(bitLength(-9007199254740993n), 54);
});

test('bitLength: 20000 pseudo-random values across all sizes', () => {
  let s = 123456789;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s;
  };
  for (let i = 0; i < 20000; i++) {
    const words = 1 + (next() % 5);
    let v = 0n;
    for (let k = 0; k < words; k++) v = (v << 32n) | BigInt(next());
    v >>= BigInt(next() % 64);
    if (next() & 1) v = -v;
    eq(bitLength(v), viaBinary(v), String(v));
  }
});
