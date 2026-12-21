import { createHash } from 'node:crypto';
import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const PINNED = ["1b24d338b910", "d9f4b6097c4e", "d334e8caa9f5", "44372ade2589"];

const banded = ({ n, m, decimal }) => {
  const k = (v, s) => (decimal ? (v * s).toFixed(2) : String(v));
  const lines = [];
  for (let i = 0; i < n; i++) lines.push('a' + i + ' >= 0');
  for (let i = 0; i < m; i++) {
    const terms = [];
    for (let j = i % n; j < Math.min(n, (i % n) + 8); j++) terms.push(k(((i * 7 + j * 3) % 11) + 1, 1.13) + ' a' + j);
    lines.push(terms.join(' + ') + ' <= ' + (100 + i) + (decimal ? '.5' : ''));
  }
  lines.push('maximize ' + Array.from({ length: n }, (_, j) => k(((j * 5) % 9) + 1, 0.91) + ' a' + j).join(' + '));
  return lines.join('\n');
};

test('rule prices, ranges and input ranges of banded 20 x 45 and 25 x 55 sheets, whole and decimal, are unchanged by the sparse basis inverse', () => {
  const got = [];
  for (const size of [{ n: 20, m: 45 }, { n: 25, m: 55 }]) {
    for (const decimal of [false, true]) {
      const r = solve(build(banded({ ...size, decimal })));
      const text = JSON.stringify([r.status, r.trust, r.sensitivity ? r.sensitivity.rules.map(k => [k.row, k.priceQ, k.down, k.up, k.range]) : null, r.sensitivity ? r.sensitivity.inputs : null]);
      got.push(createHash('sha256').update(text).digest('hex').slice(0, 12));
    }
  }
  eq(got.join(' '), PINNED.join(' '));
});
