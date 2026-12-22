import { createHash } from 'node:crypto';
import { test, eq } from '../lib/t.mjs';
import * as G from '../gen/lp.mjs';
import { fromFloats, solveExact } from '../../src/engine/solvers/lp/exact.js';
import { rulePrices } from '../../src/engine/analysis/sensitivity.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';

const PINNED = ["cover1:5c606fe378", "cover2:f44aed106e", "cover3:591e8896ea", "cover4:28d37b3b8c", "cover5:506d039b6d", "cover6:0e4576cc08", "cover7:6b53168ff5", "cover8:ac3d93d60a", "sparse1:6529e04bcf", "sparse2:e771d04c63", "sparse3:97e8dc3ab2", "sparse4:4d49efcb71", "sparse5:165f91d078", "sparse6:9bd343dcc1", "transport1:5d70ad582d", "transport2:b4ecee92d8", "transport3:ca85a8a82a", "transport4:b2c86cd1cb", "planning1:b3b8731b03", "planning2:75bd69ed4e", "planning3:47164fe95f", "blend1:54d4ecbb31", "blend2:7c4e7e94ff", "blend3:0e7a40862f", "blend4:897b89a014", "degenerate1:145958e09b", "degenerate2:d75b80c293", "degenerate3:86c4336b37", "degenerate4:1b711c794e", "degenerate5:8c250283c7", "degenerate6:1b711c794e"];
const OLD_SOLVES = 1220;

const cases = [];
for (let s = 1; s <= 8; s++) cases.push(['cover', s, () => G.cover(s, 10, 20, 3)]);
for (let s = 1; s <= 6; s++) cases.push(['sparse', s, () => G.randomSparse(s, 8, 12, 3)]);
for (let s = 1; s <= 4; s++) cases.push(['transport', s, () => G.transport(s, 3, 4)]);
for (let s = 1; s <= 3; s++) cases.push(['planning', s, () => G.planning(s, 3, 2)]);
for (let s = 1; s <= 4; s++) cases.push(['blend', s, () => G.blend(s, 6, 8)]);
for (let s = 1; s <= 6; s++) cases.push(['degenerate', s, () => G.degenerate(s, 8, 12)]);

const edge = v => (v === null ? null : Q.toString(v));

function digests() {
  const out = [];
  let solves = 0;
  for (const [name, s, make] of cases) {
    const p = fromFloats(make());
    const ref = solveExact(p, new Budget(3e7));
    if (ref.status !== 'optimal') {
      out.push(name + s + ':' + ref.status);
      continue;
    }
    const found = rulePrices(p, ref, { budget: new Budget(3e7) });
    if (!found) {
      out.push(name + s + ':none');
      continue;
    }
    solves += found.solves;
    const text = JSON.stringify([found.complete, found.prices.map(q => [q.row, Q.toString(q.price), Q.toString(q.down), Q.toString(q.up), q.degenerate, q.range.map(edge)])]);
    out.push(name + s + ':' + createHash('sha256').update(text).digest('hex').slice(0, 10));
  }
  return { out, solves };
}

test('rule prices, one-sided slopes and ranges on 31 LP sheets, degenerate ones included, equal what re-solving at shifted limits gave', () => {
  eq(digests().out.join(' '), PINNED.join(' '));
});

test('one-sided slopes come from the basis: less than half the re-solves', () => {
  const { solves } = digests();
  eq(solves * 2 <= OLD_SOLVES, true, 'solves ' + solves);
});

test('the 20 by 45 cover sheet needs no re-solve, and every price equals a direct exact re-solve one step either side', () => {
  const p = fromFloats(G.cover(1, 20, 45, 4));
  const ref = solveExact(p, new Budget(3e7));
  const found = rulePrices(p, ref, { budget: new Budget(3e7) });
  eq(found.solves, 0);
  eq(found.complete, true);
  eq(found.prices.length >= 10, true);
  const h = Q.div(Q.from(1), Q.from(1 << 20));
  const slope = (i, sign) => {
    const q = { ...p, rows: p.rows.map((r, k) => (k === i ? { ...r, b: sign > 0 ? Q.add(r.b, h) : Q.sub(r.b, h) } : r)) };
    const r = solveExact(q, new Budget(3e7));
    return Q.div(Q.sub(r.f, ref.f), sign > 0 ? h : Q.neg(h));
  };
  for (const pr of found.prices) {
    eq(Q.toString(pr.up), Q.toString(slope(pr.row, 1)), 'up of row ' + pr.row);
    eq(Q.toString(pr.down), Q.toString(slope(pr.row, -1)), 'down of row ' + pr.row);
  }
});
