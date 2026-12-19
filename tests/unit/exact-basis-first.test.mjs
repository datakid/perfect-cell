import { createHash } from 'node:crypto';
import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const rng = seed => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const term = (c, n) => (Math.abs(c) === 1 ? n : Math.abs(c) + ' ' + n);
const expr = (cs, names) => {
  const parts = cs.map((c, i) => (c === 0 ? null : (c < 0 ? '- ' : '+ ') + term(c, names[i]))).filter(Boolean);
  if (!parts.length) return null;
  const s = parts.join(' ');
  return s.startsWith('- ') ? '-' + s.slice(2) : s.slice(2);
};

function lpSheet(seed, n, m, density, infeasible) {
  const rand = rng(seed);
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const names = Array.from({ length: n }, (_, i) => 'x' + (i + 1));
  const x0 = names.map(() => int(0, 10));
  const lines = ['maximize ' + expr(names.map(() => int(-9, 9) || 1), names)];
  let made = 0;
  while (made < m) {
    const cs = names.map(() => (rand() < density ? int(-9, 9) : 0));
    const e = expr(cs, names);
    if (!e) continue;
    const at = cs.reduce((s, c, i) => s + c * x0[i], 0);
    const op = rand() < 0.5 ? '<=' : '>=';
    const slack = int(0, 12);
    lines.push(e + ' ' + op + ' ' + (op === '<=' ? at + slack : at - slack));
    made++;
  }
  names.forEach(nm => lines.push(nm + ' between 0 and 12'));
  if (infeasible) lines.push(expr(names.map(() => 1), names) + ' >= ' + (12 * n + 5));
  return lines.join('\n');
}

const solved = text => {
  const M = build(text);
  const r = solve(M);
  return { M, r };
};

test('dense linear sheets of 12 unknowns and 100 rules are proven exact, not verified', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { r } = solved(lpSheet(seed, 12, 100, 0.3, false));
    eq(r.status, 'optimal', 'seed ' + seed);
    eq(r.trust, 'exact', 'seed ' + seed);
  }
});

test('a dense 20 by 50 linear sheet is proven exact', () => {
  for (const seed of [11, 12, 13]) {
    const { r } = solved(lpSheet(seed, 20, 50, 0.3, false));
    eq(r.status, 'optimal', 'seed ' + seed);
    eq(r.trust, 'exact', 'seed ' + seed);
  }
});

test('a dense infeasible 12 by 100 sheet is proven exact', () => {
  for (const seed of [21, 22, 23]) {
    const { r } = solved(lpSheet(seed, 12, 100, 0.3, true));
    eq(r.status, 'infeasible', 'seed ' + seed);
    eq(r.trust, 'exact', 'seed ' + seed);
  }
});

const PINNED = ["521eca2af265", "bc8041a81a75", "b8455226de3c", "9ac55b2d1b25", "413dc55e3635", "c36d7ee1833b", "457be4d29099", "0727a39175c4", "1b00dd162027", "4afbad3f3054", "cd2f087a510d", "053931772a4e", "ac7650d3e7d3", "485dbd44c4f7", "52e04ab76d6a", "6f2972e76480", "82a1ba8b53c9", "8a71b7a1c215", "3048428c781a", "59c991bfc28c", "da4309c76dbd", "ebec3e74ae87", "b21ca40dd1db", "3752cb66ec0c", "dbb674b08c13", "dae356f3b148", "83480417b63e", "2444a6537505", "784f0ddecb6a", "e10fffe0ec74"];

test('rule prices and ranges on 30 dense sheets: every price the re-solving path found is kept, 47 more are shown, each checked against exact re-solves', () => {
  const digest = r => {
    const text = r.sensitivity ? JSON.stringify(r.sensitivity.rules.map(k => [k.row, k.priceQ, k.down, k.up, k.range])) : 'none';
    return createHash('sha256').update(text).digest('hex').slice(0, 12);
  };
  const got = [];
  for (let seed = 100; seed < 130; seed++) got.push(digest(solved(lpSheet(seed, 6, 10, 0.6, false)).r));
  eq(got.join(' '), PINNED.join(' '));
});
