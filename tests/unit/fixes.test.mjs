import { test, eq } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';

const SAMPLES = {
  E_MISSING_PAREN: 'y = (1 + 2',
  E_EXTRA_PAREN: 'y = 1 + 2)',
  E_UNKNOWN_CHAR: 'y = 2 + 3 @',
  E_JOIN_WORDS: 'total price = 3',
  E_TOLERANCE_TWICE: 'tolerance 1e-6\ntolerance 1e-7',
  E_TOLERANCE_RANGE: 'tolerance 1e-15',
  E_RESERVED_WORD: 'above = 3',
  E_DATE_INVALID: 'y = 2026-02-30',
  E_UNKNOWN_FUNCTION: 'y = sqr(3)',
  W_NAME_USED_ONCE: 'price = 10\ntotal = pirce * 2',
  W_CURRENCY_IGNORED: 'cost = $5 * 3',
  W_GOAL_SUPERSEDED: 'minimize x\nmaximize y\nx + y <= 4'
};

const apply = (text, f) => {
  const lines = text.split('\n');
  lines[f.line] = lines[f.line].slice(0, f.from) + f.insert + lines[f.line].slice(f.to);
  return lines.join('\n');
};

test('each sample sheet carries a fix, and applying it removes the diagnostic it came from', () => {
  for (const [code, text] of Object.entries(SAMPLES)) {
    const d = build(text).diagnostics.find(x => x.code === code);
    eq(!!(d && d.fix), true, code);
    eq(build(apply(text, d.fix)).diagnostics.some(x => x.code === code), false, code);
  }
});
