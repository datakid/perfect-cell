import { test, eq } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { codes, diag } from '../../src/engine/diagnostics.js';

const FIXED = {
  E_MISSING_PAREN: 'y = (1 + 2',
  E_EXTRA_PAREN: 'y = 1 + 2)',
  E_UNKNOWN_CHAR: 'y = 2 @ 3',
  E_JOIN_WORDS: 'total price = 3',
  E_TOLERANCE_TWICE: 'tolerance 1e-6\ntolerance 1e-7',
  E_TOLERANCE_RANGE: 'tolerance 1e-15',
  E_RESERVED_WORD: 'above = 3',
  E_IMPOSSIBLE_DATE: 'y = 2026-02-30',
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

test('every error and warning code has a fix or a stated reason', () => {
  for (const code of codes()) {
    if (FIXED[code]) {
      const d = build(FIXED[code]).diagnostics.find(x => x.code === code);
      eq(!!(d && d.fix), true, code);
    } else {
      const d = diag(code, 0, 0, 1, { n: 1, name: 'a', tok: 'a', v: 0 });
      eq(typeof d.why === 'string' && d.why.length > 10, true, code);
    }
  }
});

test('applying a fix removes the diagnostic it came from', () => {
  for (const [code, text] of Object.entries(FIXED)) {
    const d = build(text).diagnostics.find(x => x.code === code);
    eq(build(apply(text, d.fix)).diagnostics.some(x => x.code === code), false, code);
  }
});

test('a fix is never offered together with a reason that there is none', () => {
  for (const text of Object.values(FIXED)) for (const d of build(text).diagnostics) eq(!!(d.fix && d.why), false, d.code);
});

test('a name nothing is close to keeps the reason instead of a fix', () => {
  const d = build('y = qqqqqq(3)').diagnostics[0];
  eq([d.code, d.fix, d.why], ['E_UNKNOWN_FUNCTION', null, 'No function name is close to this one.']);
});
