import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const shown = text => {
  const M = build(text);
  return lineViews(M, solve(M)).map(v => (v.unit ? [v.shown, v.unit] : v.value));
};
const first = (text, code) => build(text).diagnostics.find(d => d.code === code);

test('mixed units on one line add in base units and print in SI', () => {
  eq(shown('mass = 5 kg + 300 g'), [[5.3, 'kg']]);
  eq(shown('v = 5 mL + 2 L'), [[0.002005, 'm^3']]);
});

test('a single unit in the literal prints in that unit', () => {
  eq(shown('d = 5 km'), [[5, 'km']]);
  eq(shown('w = 5 lb'), [[5, 'lb']]);
  eq(shown('m = 3 min'), [[3, 'min']]);
});

test('compound units read and print as SI compositions', () => {
  eq(shown('s = 36 km/h'), [[10, 'm/s']]);
  eq(shown('g = 9.81 m/s^2'), [[9.81, 'm/s^2']]);
  eq(shown('f = 2 kg * 9.81 m/s^2'), [[19.62, 'kg*m/s^2']]);
});

test('a bracketed number can carry a unit', () => {
  eq(shown('a = (2 + 3) kg'), [[5, 'kg']]);
});

test('dimensions flow through names', () => {
  eq(shown('r = 2 h\nr2 = 30 min\nsum = r + r2'), [[2, 'h'], [30, 'min'], [9000, 's']]);
  eq(shown('n = 3 L\nm = n * 2'), [[3, 'L'], [0.006, 'm^3']]);
});

test('unknowns take the dimension the rules give them', () => {
  const M = build('x + 2 kg = 5 kg');
  const R = solve(M);
  eq(R.E[M.unk[0]], 3);
  eq(M.units.dims.get(M.unk[0]), ['0', '1', '0', '0', '0', '0']);
});

test('zero fits any dimension', () => {
  eq(build('maximize x\nx <= 3 m\nx >= 0').err, -1);
  eq(build('a = 3 m\nb = a - 0').err, -1);
});

test('incompatible dimensions are an error on the line that clashes', () => {
  const M = build('x = 1\na = 3 m + 2 s');
  eq(M.err, 1);
  eq(first('x = 1\na = 3 m + 2 s', 'E_UNIT_MISMATCH').message, 'Cannot combine m and s');
  eq(first('a = 3 m + 2 kg', 'E_UNIT_MISMATCH').fix, null);
  eq(first('a = 3 m + 2 s', 'E_UNIT_MISMATCH').fix.insert, '* ');
  eq(first('x = sin(3 m)', 'E_UNIT_FUNCTION').message, 'sin needs a plain number, got m');
  eq(build('x = 2 ^ (3 m)').err, 0);
});

test('a word that is a sheet name is never a unit', () => {
  eq(shown('chairs = 3\nt = 45 chairs'), [3, 135]);
  eq(build('s = 4\nt = 3 s').units, null);
  eq(first('s = 4\nt = 3 s', 'W_UNIT_SHADOWED').message, 's is a name here, not a unit');
  eq(shown('x = 3\ny = 5 x'), [3, 15]);
  eq(shown('k = 2 min(3, 4)'), [6]);
});

test('the first unit read is announced once with its own fix', () => {
  const d = build('mass = 5 kg + 300 g').diagnostics.filter(x => x.code === 'I_UNIT_READ');
  eq(d.map(x => x.message), ['kg read as kilogram. Write 5 * kg to use it as a name']);
  eq(d[0].fix.insert, '5 * kg');
});

test('sheets without units carry no unit data', () => {
  eq(build('a = 2\nb = a * 3').units, null);
});

test('a unit after a number binds to that number before a division', () => {
  eq(shown('v = 10 m / 2 s'), [[5, 'm/s']]);
  eq(shown('a = 12 kg / 3 kg'), [4]);
  eq(shown('v = 60 km / 2 h')[0][0].toFixed(4), '8.3333');
  eq(shown('v = 10 m / 2 s * 3'), [[15, 'm/s']]);
  eq(shown('w = 6 kg / 2 kg / 3'), [1]);
  eq(shown('v = (10 m) / (2 s)'), [[5, 'm/s']]);
});

test('a bare expression line prints its unit', () => {
  eq(shown('5 kg + 300 g'), [[5.3, 'kg']]);
  eq(shown('3 m * 2'), [[6, 'm']]);
  eq(shown('x = 4\nx * 2'), [4, 8]);
});

test('to converts the display, plain and compound units', () => {
  eq(shown('d = 5 km to m'), [[5000, 'm']]);
  eq(shown('t = 90 min to h'), [[1.5, 'h']]);
  eq(shown('x = 3 h\ny = x to min'), [[3, 'h'], [180, 'min']]);
  eq(shown('v = 36 km/h to m/s'), [[10, 'm/s']]);
  eq(shown('to = 4\nz = to * 2'), [4, 8]);
});

test('to with an unknown unit or another dimension is an error on its line', () => {
  ok(first('d = 5 km to xyz', 'E_UNIT_UNKNOWN').message.startsWith('Unknown unit xyz. Units that exist: m, km'));
  eq(first('d = 5 km to xyz', 'E_UNIT_UNKNOWN').fix, null);
  eq(first('d = 5 km to inchs', 'E_UNIT_UNKNOWN').fix.insert, 'inch');
  eq(first('d = 5 kg to m', 'E_UNIT_MISMATCH').message, 'Cannot combine kg and m');
  eq(build('d = 5 to m').err, 0);
});

test('a currency amount followed by m is an error, not metres', () => {
  for (const s of ['x = $5m', 'x = €3 m', 'x = £2.5m + 1', '$5m']) eq(first(s, 'E_CURRENCY_METRE').message, 'For five million write 5000000. For a name write 5 * m.');
  for (const s of ['x = $5/kg', 'x = $5 km', 'm = 2\nx = $5m', 'x = $5 mm', 'x = 5 m', 'x = $5 min', 'price = $5\nd = 3 m']) eq(first(s, 'E_CURRENCY_METRE'), undefined);
});

test('a comparison in if has its own units, apart from the two results', () => {
  for (const s of ['y = if 2 > 1 then 2 m else 3 m', 'y = if 2 m > 1 m then 2 else 3', 'x = 5 kg\ny = if x > 1000 g then 2 m else 3 m']) eq(build(s).diagnostics.filter(d => d.severity === 'error'), []);
  eq(shown('x = 5 kg\ny = if x > 1000 g then 2 else 3')[1], 2);
  ok(first('y = if 2 m > 1 s then 2 else 3', 'E_UNIT_MISMATCH'));
});

test('a spelled out unit is warned about, a name is not', () => {
  for (const s of ['x = 6 in', 'x = 4 ft + 6 in', 'x = 5 meters']) ok(first(s, 'W_UNIT_SPELLED'), s);
  for (const s of ['hours = 3\nx = 2 hours', 'x = 2 hours\nmaximize hours\nhours <= 3', 'x in {1, 2}\nmaximize x', 'maximize 3 chairs\nchairs <= 2']) eq(first(s, 'W_UNIT_SPELLED'), undefined);
});
