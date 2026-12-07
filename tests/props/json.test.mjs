import { test, eq, ok } from '../lib/t.mjs';
import { build, solve, toJSON, fromJSON } from '../../src/engine/index.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LINES = ['x + y = 10', 'x - y = 2', 'x >= 0', 'y >= 0', 'maximize x + 2y', 'minimize x', 'x^2 + y^2 <= 25', 'x * y >= 4', 'integer x', 'y = ?', 'x <= 7', 'z = x / y', 'sqrt(x) = y', 'x = ? 3', 'x + y > 20', 'price = 12', 'profit = price * (20 - price)', 'maximize profit', 'tolerance 1e-8', 'x between 1 and 9', 'y <= min(x, 5)', 'a = b + 1', 'b = a / 2'];

const same = (a, b) => JSON.stringify(a, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : Object.is(v, -0) ? 0 : v)) === JSON.stringify(b, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : Object.is(v, -0) ? 0 : v));

test('P-json: fromJSON(toJSON(r)) gives back r for 600 random sheets, ms apart', () => {
  const r = rng(0x150A);
  const statuses = new Set();
  for (let i = 0; i < 600; i++) {
    const n = 1 + Math.floor(r() * 5);
    const text = Array.from({ length: n }, () => LINES[Math.floor(r() * LINES.length)]).join('\n');
    const m = build(text);
    if (m.err >= 0) continue;
    const result = solve(m);
    statuses.add(result.status);
    const back = fromJSON(toJSON(result, text));
    ok(same({ ...back, ms: 0 }, { ...result, ms: 0 }), 'round trip of ' + JSON.stringify(text));
    eq(JSON.parse(toJSON(result, text)).sheet, text);
  }
  for (const s of ['solved', 'optimal', 'infeasible', 'unbounded']) ok(statuses.has(s), 'no sheet gave ' + s);
});
