import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const chain = n => 'minimize ' + Array.from({ length: n - 1 }, (_, i) => '(1 - v' + i + ')^2 + 100*(v' + (i + 1) + ' - v' + i + '^2)^2').join(' + ') + '\nv0 <= 5';
const has = r => r.notes.some(n => n.code === 'N_UNSETTLED');

test('a search that runs out of steps near its start is not called unbounded', () => {
  const r = solve(build(chain(120)));
  eq([r.status, r.trust, has(r)], ['optimal', 'unproven', true]);
});

test('a goal that runs away is still unbounded', () => {
  for (const sheet of ['maximize x^2', 'minimize x^3', 'minimize sin(x) + x']) {
    const r = solve(build(sheet));
    eq([r.status, has(r)], ['unbounded', false]);
  }
});
