import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';

const errors = sheet => build(sheet).diagnostics.filter(d => d.severity === 'error').map(d => d.code);

test('a currency amount followed by m is an error', () => {
  for (const sheet of ['r = $5m', 'r = €3 m', 'r = 5m €', 'r = -$5m', 'r = 2 - $5m', 'x <= $5m\nmaximize x']) eq(errors(sheet).join(), 'E_MONEY_METRE');
  ok(build('r = $2.5m').diagnostics.some(d => d.message === 'For 2.5 million write 2500000. For a name write 2.5 * m'));
});

test('metres without currency and m used as a name stay as they were', () => {
  for (const sheet of ['r = 5 m', 'r = $5/kg', 'r = $5 km', 'm = 2\nr = $5m', 'r = $5*m', 'r = $5k']) eq(errors(sheet).join(), '');
});
