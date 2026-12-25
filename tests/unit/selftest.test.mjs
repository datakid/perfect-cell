import { test, eq } from '../lib/t.mjs';
import { cases, judge } from '../../src/ui/selftest.js';

test('the app self-test holds 300 different sheets', () => {
  eq(cases().length, 300);
  eq(new Set(cases().map(c => c.sheet)).size, 300);
});

test('every sheet in the app self-test passes', () => {
  eq(cases().map(c => [c.id, judge(c)]).filter(([, reason]) => reason), []);
});
