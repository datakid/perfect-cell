import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';
import { certify } from '../../src/engine/audit/certify.js';

const M = build('x >= 0\ny >= 0\nx / 3 + y / 7 <= 1\nx / 11 + y / 13 <= 0.5\nmaximize x / 17 + y / 19');
const context = { completeSearch: true, crossChecked: true, sheetClass: 'affine' };
const trustOf = certificate => {
  const R = solve(M);
  return certify(M, R, certificate, context);
};
const certificate = { kind: 'lp-optimal', x: ['0', '13/2'], y: ['12/3553', '0', '0', '-13/19'] };

test('sums over mixed denominators accept the exact certificate', () => {
  eq(trustOf(certificate), 'exact');
});

test('sums over mixed denominators reject a value that is off by one part in 10^30', () => {
  const off = { ...certificate, x: ['0', '6500000000000000000000000000001/1000000000000000000000000000000'] };
  ok(trustOf(off) !== 'exact');
});
