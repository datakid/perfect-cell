import { test, eq, ok } from '../lib/t.mjs';
import { build, solve, examples } from '../../src/engine/index.js';
import { CODES, FIXES, NO_FIX, trailingOperator, extraArguments, reversedRange, nearestLimit, withoutGap } from '../../src/engine/diagnostics.js';

const apply = (text, f) => {
  const lines = text.split('\n');
  lines[f.line] = lines[f.line].slice(0, f.from) + f.insert + lines[f.line].slice(f.to);
  return lines.join('\n');
};
const find = (text, code) => build(text).diagnostics.find(d => d.code === code);
const answer = text => {
  const R = solve(build(text));
  return JSON.stringify([R.status, R.trust, R.f, Array.from(R.x)]);
};

const FIXED = [
  ['E_UNEXPECTED_TOKEN', 'x = 3 * * 4', 'x = 3 * 4', 'Delete'],
  ['E_UNEXPECTED_TOKEN', 'x = * 3', 'x = 3', 'Delete'],
  ['E_UNEXPECTED_TOKEN', 'x = 3 +* 4', 'x = 3 + 4', 'Delete'],
  ['E_UNFINISHED', 'x = 3 +', 'x = 3', 'Delete +'],
  ['E_UNFINISHED', 'x = 3 * 4 -   # tail', 'x = 3 * 4   # tail', 'Delete -'],
  ['E_UNFINISHED', 'x = 3 ^', 'x = 3', 'Delete ^'],
  ['E_UNFINISHED', 'x = 3 /', 'x = 3', 'Delete /'],
  ['E_MISSING_PAREN', 'x = (1 + 2', 'x = (1 + 2)', 'Insert )'],
  ['E_EXTRA_PAREN', 'x = 1)', 'x = 1', 'Delete'],
  ['E_UNKNOWN_FUNCTION', 'sqr(x) = 4', 'sqrt(x) = 4', 'Use sqrt'],
  ['E_DATE_INVALID', 'y = 2026-02-30', 'y = 2026 - 02 - 30', 'Write as subtraction: 2026 - 02 - 30'],
  ['E_UNIT_MISMATCH', 'a = 3 m + 2 s', 'a = 3 m + 2 * s', 'Insert *'],
  ['E_UNIT_UNKNOWN', 'd = 5 km to inchs', 'd = 5 km to inch', 'Use inch'],
  ['E_UNIT_UNKNOWN', 'w = 5 lb to kgg', 'w = 5 lb to kg', 'Use kg'],
  ['E_DATE_INVALID', 'x = 2027-13-01 + 1', 'x = 2027 - 13 - 01 + 1', 'Write as subtraction: 2027 - 13 - 01'],
  ['E_FUNCTION_ARITY', 'x = sqrt(1, 2)', 'x = sqrt(1)', 'Delete the extra argument'],
  ['E_FUNCTION_ARITY', 'x = sqrt(1, 2, 3)', 'x = sqrt(1)', 'Delete the extra arguments'],
  ['E_FUNCTION_ARITY', 'x = 2 * abs((1 + 2), 5) + 1', 'x = 2 * abs((1 + 2)) + 1', 'Delete the extra argument'],
  ['E_JOIN_WORDS', 'y = a b', 'y = a_b', 'Join with _'],
  ['E_RESERVED_WORD', 'above = 3', 'above_ = 3', 'Rename to above_'],
  ['E_BAD_NUMBER', 'x = 1e', 'x = 1', 'Delete e'],
  ['E_UNKNOWN_CHAR', 'x = 3 @', 'x = 3', 'Delete'],
  ['E_UNKNOWN_CHAR', 'x = 3 @ + 1', 'x = 3 + 1', 'Delete'],
  ['E_GUESS_NOT_NUMBER', 'x = ? y + 1', 'x = ?', 'Delete the starting guess'],
  ['E_GUESS_NOT_NUMBER', 'y = 2\nx = ? y   # start', 'y = 2\nx = ?   # start', 'Delete the starting guess'],
  ['E_LIST_USE', 'p = [1, 2]\nx = ?\nx + p = 5', 'p = [1, 2]\nx = ?\nx + sum(p) = 5', 'Use sum(p)'],
  ['E_RANGE_BAD', 'r = sum(5..1)', 'r = sum(1..5)', 'Use 1..5'],
  ['E_RANGE_BAD', 'r = sum(12 .. 10)', 'r = sum(10..12)', 'Use 10..12'],
  ['E_TOLERANCE_RANGE', 'tolerance 5\nx = ?', 'tolerance 1e-3\nx = ?', 'Use 1e-3'],
  ['E_TOLERANCE_RANGE', 'tolerance 1e-20\nx = ?', 'tolerance 1e-12\nx = ?', 'Use 1e-12'],
  ['E_TOLERANCE_RANGE', 'tolerance 0\nx = ?', 'tolerance 1e-12\nx = ?', 'Use 1e-12'],
  ['E_TOLERANCE_TWICE', 'tolerance 1e-5\ntolerance 1e-6\nx = ?', 'tolerance 1e-5\n\nx = ?', 'Delete line'],
  ['E_BUDGET_RANGE', 'budget 5\nx = ?', 'budget 1e4\nx = ?', 'Use 1e4'],
  ['E_BUDGET_RANGE', 'budget 1e12\nx = ?', 'budget 1e10\nx = ?', 'Use 1e10'],
  ['E_BUDGET_TWICE', 'budget 1e5\nbudget 2e5\nx = ?', 'budget 1e5\n\nx = ?', 'Delete line'],
  ['W_NAME_USED_ONCE', 'price = 10\nprofit = pirce * 3\nmaximize profit', 'price = 10\nprofit = price * 3\nmaximize profit', 'Use price'],
  ['W_GOAL_SUPERSEDED', 'maximize x\nminimize x\nx <= 5\nx >= 1', '\nminimize x\nx <= 5\nx >= 1', 'Delete line'],
  ['W_CURRENCY_IGNORED', 'x = $5', 'x = 5', 'Delete $'],
  ['W_CURRENCY_IGNORED', 'x = 5€ + 2', 'x = 5 + 2', 'Delete €']
];

const UNFIXED = [
  ['E_UNEXPECTED_TOKEN', 'x = 3 ? 4'],
  ['E_UNFINISHED', 'x = ('],
  ['E_UNFINISHED', 'x = sqrt('],
  ['E_EXTRA_PAREN', 'x = sqrt()'],
  ['E_UNKNOWN_FUNCTION', 'y = 2\nz = foo(y)'],
  ['E_BAD_NUMBER', 'x = 1.2.3'],
  ['E_UNIT_MISMATCH', 'a = 3 m + 2 kg'],
  ['E_UNIT_UNKNOWN', 'd = 5 km to xyz'],
  ['E_UNIT_FUNCTION', 'x = sin(3 m)'],
  ['E_CURRENCY_METRE', 'x = $5m'],
  ['W_UNIT_SPELLED', 'x = 6 in'],
  ['E_UNIT_POWER', 'x = 2 ^ (3 m)'],
  ['W_UNIT_SHADOWED', 's = 4\nt = 3 s'],
  ['E_BAD_NUMBER', 'x = 2e+'],
  ['E_EMPTY_SIDE', 'x >= '],
  ['E_EMPTY_SIDE', '= 3'],
  ['E_EMPTY_SIDE', 'x + y <= '],
  ['E_SET_VALUES', 'x in {1, a}'],
  ['E_IF_CONDITION', 'y = if 3 then 1 else 2'],
  ['E_IF_CONDITION', 'y = if 1 < 2 then 1'],
  ['E_LIST_LENGTH', 'a = [1, 2]\nb = [1, 2, 3]\nc = sum(a + b)'],
  ['E_LIST_DIVIDE', 'a = [1, 2]\nc = sum(a / 0)'],
  ['E_LIST_EMPTY', 'a = []\nc = sum(a)'],
  ['E_RANGE_BAD', 'r = sum(1..20000)'],
  ['E_RANGE_BAD', 'r = sum(1.5..4)'],
  ['E_TOLERANCE_RANGE', 'tolerance big\nx = ?'],
  ['E_BUDGET_RANGE', 'budget lots\nx = ?'],
  ['W_REDEFINED_AS_RULE', 'x = 3\nx = 4'],
  ['W_GOAL_SUPERSEDED', 'x = 2*y\nmaximize x by changing y\nminimize x\ny >= 1\ny <= 3'],
  ['W_GOAL_SUPERSEDED', 'maximize x <= 5\nminimize x\nx >= 1']
];

test('every error and warning code either has a fix rule or a stated reason why it cannot, never both', () => {
  const kinds = CODES.filter(c => /^[EW]_/.test(c));
  for (const c of kinds) {
    ok((c in FIXES) !== (c in NO_FIX), c + ' must be in exactly one of FIXES and NO_FIX');
    const text = FIXES[c] ?? NO_FIX[c];
    ok(typeof text === 'string' && /^[A-Z].*[.]$/.test(text) && text.length > 20, c + ' needs a sentence');
  }
  for (const c of [...Object.keys(FIXES), ...Object.keys(NO_FIX)]) ok(kinds.includes(c), c + ' is not an error or warning code');
  eq(Object.keys(FIXES).length + Object.keys(NO_FIX).length, kinds.length);
});

test('every code in the fix table has a case that offers a fix and every code without one has cases that offer none', () => {
  const offered = new Set(FIXED.map(c => c[0]));
  for (const c of Object.keys(FIXES)) ok(offered.has(c), c + ' has no case with a fix');
  for (const c of Object.keys(NO_FIX)) {
    ok(UNFIXED.some(u => u[0] === c), c + ' has no case without a fix');
    ok(!offered.has(c), c + ' is in NO_FIX but a case offers a fix');
  }
});

test('each fix is offered with its label, lands where the diagnostic points, and gives the expected line', () => {
  for (const [code, text, expected, label] of FIXED) {
    const d = find(text, code);
    ok(d, code + ' on ' + JSON.stringify(text));
    ok(d.fix, 'fix of ' + code + ' on ' + JSON.stringify(text));
    eq(d.fix.label, label, code + ' ' + JSON.stringify(text));
    eq(apply(text, d.fix), expected, code + ' ' + JSON.stringify(text));
  }
});

test('where a fix cannot be offered safely the diagnostic still points at the exact characters and carries no fix', () => {
  for (const [code, text] of UNFIXED) {
    const M = build(text);
    const d = M.diagnostics.find(x => x.code === code);
    ok(d, code + ' on ' + JSON.stringify(text));
    eq(d.fix, null, code + ' ' + JSON.stringify(text));
    ok(d.line >= 0 && d.line < M.lines.length, 'line of ' + code);
    ok(d.from >= 0 && d.from <= d.to && d.to <= M.lines[d.line].length, 'span of ' + code + ' ' + d.from + '-' + d.to);
  }
});

test('after an error fix the line reads, after a warning fix the answer is the same', () => {
  for (const [code, text] of FIXED) {
    const d = find(text, code);
    const next = apply(text, d.fix);
    const M = build(next);
    if (d.severity === 'error') {
      ok(!M.diagnostics.some(x => x.code === code && x.line === d.line), code + ' remains on ' + JSON.stringify(next));
      ok(M.out[d.line].k !== 'err' || code.endsWith('_TWICE'), 'line still fails after the fix of ' + code + ': ' + JSON.stringify(next));
    } else if (code !== 'W_NAME_USED_ONCE') {
      ok(!M.diagnostics.some(x => x.code === code), code + ' remains on ' + JSON.stringify(next));
      eq(answer(next), answer(text), 'answer changed by the fix of ' + code);
    }
  }
});

test('a fix that would leave the line unreadable is never offered: fuzzing every example with stray edits', () => {
  let s = 12345;
  const rnd = n => (s = (s * 16807) % 2147483647) % n;
  const junk = ['*', '+', ')', '(', '@', ' ? ', ',', '1e', '..', '$', ' 2', '=', '<'];
  let fixes = 0, errors = 0;
  for (const ex of examples) {
    const lines = ex.t.split('\n');
    for (let round = 0; round < 60; round++) {
      const next = lines.slice();
      const i = rnd(next.length), at = rnd(next[i].length + 1);
      next[i] = rnd(3) === 0 ? next[i].slice(0, at) + next[i].slice(at + 1 + rnd(3)) : next[i].slice(0, at) + junk[rnd(junk.length)] + next[i].slice(at);
      const text = next.join('\n');
      const M = build(text);
      for (const d of M.diagnostics) {
        ok(d.line >= 0 && d.line < M.lines.length && d.from >= 0 && d.from <= d.to && d.to <= M.lines[d.line].length, 'span of ' + d.code + ' on ' + JSON.stringify(text));
        if (d.severity !== 'error') continue;
        errors++;
        if (!d.fix || /_TWICE$/.test(d.code)) continue;
        fixes++;
        const after = build(apply(text, d.fix));
        ok(after.out[d.fix.line].k !== 'err', 'line still fails after ' + d.code + ' fix: ' + JSON.stringify(apply(text, d.fix)));
      }
    }
  }
  ok(errors > 200 && fixes > 40, errors + ' errors, ' + fixes + ' fixes');
});

test('a name used once is only reported when a similar sheet name exists, so its warning always carries the fix', () => {
  for (const text of ['a = 1\nb = zzzz + a', 'alpha = 2\nzzzzzz = alpha + 1\nqwerty = 1']) eq(build(text).diagnostics.some(d => d.code === 'W_NAME_USED_ONCE'), false);
  for (const text of ['price = 10\nprofit = pirce * 3\nmaximize profit', 'width = 4\nheight = 5\narea = widht * height\nmaximize area by changing width']) {
    const d = find(text, 'W_NAME_USED_ONCE');
    ok(d && d.fix && d.fix.insert.length > 0, JSON.stringify(text));
  }
});

test('the text helpers behind the fixes', () => {
  eq(trailingOperator('x = 3 +', 7), { from: 5, to: 7, op: '+' });
  eq(trailingOperator('x = 3 )', 7), null);
  eq(trailingOperator('+', 1), { from: 0, to: 1, op: '+' });
  eq(extraArguments('x = sqrt(1, 2)', 4, 14, 1), [10, 13]);
  eq(extraArguments('x = max(1, f(2, 3), 4)', 4, 22, 2), [18, 21]);
  eq(extraArguments('x = sqrt(1, 2)', 4, 14, 'at least 1'), null);
  eq(extraArguments('x = sqrt(1, 2', 4, 13, 1), null);
  eq(reversedRange('5..1'), '1..5');
  eq(reversedRange('1..5'), null);
  eq(reversedRange('3..3'), null);
  eq(reversedRange('10000..1'), '1..10000');
  eq(reversedRange('10001..1'), null);
  eq(reversedRange('1.5..4'), null);
  eq(nearestLimit('5', 1e-12, 1e-3, 'lo', 'hi'), 'hi');
  eq(nearestLimit('1e-20', 1e-12, 1e-3, 'lo', 'hi'), 'lo');
  eq(nearestLimit('1e-5', 1e-12, 1e-3, 'lo', 'hi'), null);
  eq(nearestLimit('1e-3', 1e-12, 1e-3, 'lo', 'hi'), null);
  eq(nearestLimit('1e-12', 1e-12, 1e-3, 'lo', 'hi'), null);
  eq(nearestLimit('', 1e-12, 1e-3, 'lo', 'hi'), null);
  eq(nearestLimit('big', 1e-12, 1e-3, 'lo', 'hi'), null);
  eq(nearestLimit('Infinity', 1e-12, 1e-3, 'lo', 'hi'), null);
  eq(withoutGap('x =   y', 6), 3);
  eq(withoutGap('xy', 1), 1);
});

test('a rename fix changes every use of the name, so the sheet has no error of that code left', () => {
  const sheet = 'above = 3\ny = above + above\nz = y + 1';
  const d = build(sheet).diagnostics.find(x => x.code === 'E_RESERVED_WORD');
  const edits = [d.fix, ...(d.fix.also || [])].sort((a, b) => b.line - a.line || b.from - a.from);
  const lines = sheet.split('\n');
  for (const f of edits) lines[f.line] = lines[f.line].slice(0, f.from) + f.insert + lines[f.line].slice(f.to);
  const after = build(lines.join('\n'));
  eq(after.err, -1);
  eq(lines.join('\n'), 'above_ = 3\ny = above_ + above_\nz = y + 1');
});
