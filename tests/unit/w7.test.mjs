import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';
import { dayText } from '../../src/ui/format.js';

const shown = text => {
  const M = build(text);
  return lineViews(M, solve(M)).map(v => (v.unit ? [v.shown, v.unit] : v.value));
};
const apply = (text, f) => {
  const lines = text.split('\n');
  [f, ...(f.also || [])].sort((a, b) => b.line - a.line || b.from - a.from).forEach(x => { lines[x.line] = lines[x.line].slice(0, x.from) + x.insert + lines[x.line].slice(x.to); });
  return lines.join('\n');
};
const first = (text, code) => build(text).diagnostics.find(d => d.code === code);

test('to after a division converts the whole quotient', () => {
  eq(shown('y = 3 km / 1 h to km/h'), [[3, 'km/h']]);
  eq(shown('y = 60 km / 2 h to km/h'), [[30, 'km/h']]);
  eq(shown('y = (60 km) / (2 h) to km/h'), [[30, 'km/h']]);
  eq(shown('y = 3 km / 1 h to m/s')[0][1], 'm/s');
  eq(first('y = 3 km / 1 h to kg', 'E_UNIT_MISMATCH').message, 'Cannot combine m/s and kg');
});

test('if is a keyword like above: renamed everywhere by one click, the sheet then shows 6', () => {
  const sheet = 'if = 2\ny = if * 3';
  const d = first(sheet, 'E_RESERVED_WORD');
  eq(d.message, '“if” is a keyword');
  const fixed = apply(sheet, d.fix);
  eq(fixed, 'if_ = 2\ny = if_ * 3');
  eq(build(fixed).err, -1);
  eq(shown(fixed), [2, 6]);
  eq(shown('y = if 3 > 2 then 5 else 6'), [5]);
});

test('every use of a misspelt function is renamed together, and a reason is only given when true', () => {
  const sheet = 'y = sqt(4) + sqt(9)';
  const d = first(sheet, 'E_UNKNOWN_FUNCTION');
  eq(d.fix.label, 'Use sqrt');
  eq(shown(apply(sheet, d.fix)), [5]);
  eq(first('y = sqt(4)\nz = sqt(9) + 1', 'E_UNKNOWN_FUNCTION').fix.also.length, 1);
  eq(first('y = qqqqqq(4)', 'E_UNKNOWN_FUNCTION').fix, null);
});

test('a unit word that is a sheet name is reported the same way for every symbol', () => {
  for (const w of ['s', 'g', 'm', 'h', 'kg']) {
    eq(first(w + ' = 3\ny = 5 ' + w, 'W_UNIT_SHADOWED').message, w + ' is a name here, not a unit');
    eq(shown(w + ' = 3\ny = 5 ' + w), [3, 15]);
  }
});

test('a word that is not a unit is named, with the units that exist and the nearest as a fix', () => {
  const cases = [['d = 2 L to ml', 'ml', 'Use mL'], ['d = 1 ft to in', 'in', 'Use inch'], ['d = 1 mile to km', 'mile', 'Use mi'], ['d = 5 Kg to lb', 'Kg', 'Use kg']];
  for (const [sheet, word, label] of cases) {
    const d = first(sheet, 'E_UNIT_UNKNOWN');
    ok(d.message.startsWith('Unknown unit ' + word + '. Units that exist: m, km'), sheet);
    eq(d.fix.label, label, sheet);
  }
  eq(first('d = 5 to m', 'E_UNIT_MISMATCH').message, 'Cannot combine a plain number and m');
});

test('empty brackets say so, a half day is shown, and a year below 1000 is a date', () => {
  eq(build('y = sin()').diagnostics[0].message, 'Unexpected “)”: nothing between the brackets');
  eq(build('y = (1 + 2))').diagnostics[0].message, 'Unmatched )');
  eq(dayText(20488.5), '2026-02-04 + 0.5 day');
  eq(dayText(20488), '2026-02-04');
  eq(shown('d = 0999-12-31'), [-354286]);
  eq(build('d = 0999-12-31').diagnostics.some(d => d.code === 'I_DATE_READ'), true);
  eq(first('d = 0999-02-30', 'E_DATE_INVALID').message, 'Not a calendar date: 0999-02-30');
});
