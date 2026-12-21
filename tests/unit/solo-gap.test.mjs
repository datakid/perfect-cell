import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { provesGap, soloBox } from '../../src/engine/audit/enclosure.js';
import { soloGap } from '../../src/engine/solvers/gap-sheet.js';
import { checkCertificate } from '../oracle/check-cert.mjs';

const answer = sheet => { const M = build(sheet), r = solve(M); return { M, r, at: name => r.E[M.names.indexOf(name)] }; };
const certOf = sheet => { const { M, r } = answer(sheet); return { M, cert: soloGap(M, r.x).certificate }; };
const engineSays = (M, cert) => { try { return provesGap(M, cert); } catch (e) { return false; } };

const TIGHT = [
  'maximize y\ny <= 10\ny <= x * x + 10\nx between -5 and 5',
  'minimize y\ny >= 3\ny >= x * x - 100\nx between -4 and 4',
  'maximize y\ny <= 10\ny <= 10 - x * x\nx between -5 and 5',
  'maximize y\n4 * y <= 10\ny <= x^2 + 5\nx between -5 and 5',
  'minimize y\n2 * y >= 7\ny >= x^2 - 9\nx between -3 and 3'
];

test('one unknown bounded by a stated rule is enclosed when the other rules leave the bound reachable', () => {
  for (const sheet of TIGHT) {
    const { r } = answer(sheet);
    eq([r.status, r.trust], ['optimal', 'enclosed'], sheet);
    ok(r.gap.upper - r.gap.lower < 1e-9, sheet + ' ' + JSON.stringify(r.gap));
  }
});

test('adv-002 reads enclosed with x 0 and y 10', () => {
  const sheet = 'y <= abs(x - 3000)\ny <= 10\nmaximize y\nx between 0 and 6000';
  const { r, at } = answer(sheet);
  eq([r.status, r.trust, at('x'), at('y')], ['optimal', 'enclosed', 0, 10]);
});

test('abs, min and max in a rule are read exactly', () => {
  for (const sheet of [
    'maximize y\ny <= 10\ny <= max(x, 10)\nx between -5 and 5',
    'maximize y\ny <= 10\ny <= min(x + 20, 30)\nx between 0 and 5',
    'maximize y\ny <= 10\ny <= abs(x) + 10\nx between -5 and 5',
    'minimize y\ny >= 3\ny >= 0 - abs(x)\nx between -5 and 5'
  ]) eq(answer(sheet).r.trust, 'enclosed', sheet);
});

test('the same certificates pass the independent checker', () => {
  for (const sheet of TIGHT) {
    const { M, cert } = certOf(sheet);
    eq(engineSays(M, cert), true, sheet);
    eq(checkCertificate(sheet, cert).ok, true, sheet);
  }
});

test('engine and independent checker refuse the same altered certificates', () => {
  const sheet = TIGHT[0];
  const { M, cert } = certOf(sheet);
  const edits = {
    'lower raised': c => ({ ...c, lower: '-9' }),
    'upper below the value': c => ({ ...c, upper: -11 }),
    'closed side of the box lowered': c => ({ ...c, box: { lo: c.box.lo, hi: ['9', c.box.hi[1]] } }),
    'other unknown box narrowed': c => ({ ...c, box: { lo: c.box.lo, hi: [c.box.hi[0], '4'] } }),
    'open side above the closed side': c => ({ ...c, box: { lo: ['11', c.box.lo[1]], hi: c.box.hi } }),
    'point breaks a rule': c => ({ ...c, xUpper: [11, 0], upper: -11 }),
    'point outside the other box': c => ({ ...c, xUpper: [10, 9] }),
    'other unknown box starts above its lower bound': c => ({ ...c, box: { lo: [c.box.lo[0], '-4'], hi: c.box.hi } })
  };
  for (const [name, edit] of Object.entries(edits)) {
    const c = edit(cert);
    eq(engineSays(M, c), false, 'engine: ' + name);
    eq(checkCertificate(sheet, c).ok, false, 'oracle: ' + name);
  }
});

test('the open side of the box can be any finite number below the closed side', () => {
  const sheet = TIGHT[0];
  const { M, cert } = certOf(sheet);
  for (const lo of ['-1000000', '0', '19/2', '10']) {
    const c = { ...cert, box: { lo: [lo, cert.box.lo[1]], hi: cert.box.hi } };
    eq(engineSays(M, c), true, lo);
    eq(checkCertificate(sheet, c).ok, true, lo);
  }
});

const UNPROVEN = [
  ['the goal is the unknown plus one', 'maximize y + 1\ny <= 10\ny <= abs(x - 3000)\nx between 0 and 6000'],
  ['the goal is the unknown times two', 'maximize 2 * y\ny <= 10\ny <= abs(x - 3000)\nx between 0 and 6000'],
  ['the goal is two unknowns', 'maximize x + y\ny <= 10\ny <= abs(x - 3000)\nx between 0 and 6000'],
  ['the goal is the negated unknown', 'maximize 0 - y\ny >= 3\ny >= x * x - 100\nx between -4 and 4'],
  ['the upper rule is missing', 'maximize y\ny <= abs(x - 3000)\nx between 0 and 6000'],
  ['only a lower rule is stated for a maximum', 'maximize y\ny >= 0\ny <= x * x + 1\nx between -3 and 3'],
  ['the stated bound is on the wrong side for a minimum', 'minimize y\ny <= 10\ny >= x * x - 100\nx between -4 and 4'],
  ['the rule is not binding', 'y <= abs(x - 3000)\ny <= 10\nmaximize y\nx between 2995 and 3005'],
  ['a min caps the unknown below the rule', 'maximize y\ny <= 10\ny <= min(x, 8)\nx between 0 and 6000'],
  ['the unknown is inside an abs', 'maximize y\ny <= 10\nabs(y) <= x\nx between 1 and 6000'],
  ['the unknown is in a product with another unknown', 'maximize y\ny <= 10\ny * x <= 50\nx between 1 and 5'],
  ['the unknown is in a product that is always true', 'maximize y\ny <= 10\nx * y >= 0\ny <= x * x + 10\nx between -5 and 5'],
  ['the unknown is in a power', 'maximize y\ny <= 10\ny^2 <= x * x + 100\nx between -5 and 5'],
  ['a definition uses the unknown in a product', 'maximize y\ny <= 10\nw = y * x\nw <= 40\nx between 1 and 5'],
  ['another unknown has one bound only', 'maximize y\ny <= 10\ny <= x * x\nx >= 0'],
  ['the rule is strict', 'maximize y\ny < 10\ny <= x * x + 10\nx between -5 and 5'],
  ['the bound is not a binary fraction', 'maximize y\n3 * y <= 10\ny <= x^2 + 5\nx between -5 and 5'],
  ['the unknown is whole', 'y is whole\nmaximize y\ny <= 10.5\ny <= x * x + 10\nx between -5 and 5'],
  ['the unknown is defined by an equation', 'maximize y\ny <= 10\ny = x * x\nx between 0 and 5']
];

test('sheets outside the rule stay unproven or exact, never enclosed', () => {
  for (const [name, sheet] of UNPROVEN) {
    const { r } = answer(sheet);
    ok(r.trust !== 'enclosed', name + ': ' + r.trust);
  }
});

test('the values of the unproven sheets are still right', () => {
  const values = { 'the goal is the unknown plus one': 11, 'the goal is the unknown times two': 20, 'the upper rule is missing': 3000, 'the rule is not binding': 5, 'a min caps the unknown below the rule': 8, 'the unknown is in a product with another unknown': 10, 'the rule is strict': 10 };
  for (const [name, sheet] of UNPROVEN) if (name in values) ok(Math.abs(answer(sheet).r.f - values[name]) < 1e-6, name);
});

test('soloBox says which side is open', () => {
  const max = soloBox(build('maximize y\ny <= 10\ny <= x * x + 10\nx between -5 and 5'));
  eq([max.open, max.lo[max.j], max.hi[max.j] !== null], ['lo', null, true]);
  const min = soloBox(build('minimize y\ny >= 3\ny >= x * x - 100\nx between -4 and 4'));
  eq([min.open, min.hi[min.j], min.lo[min.j] !== null], ['hi', null, true]);
  eq(soloBox(build('maximize y + 1\ny <= 10\nx between 0 and 1')), null);
  eq(soloBox(build('minimize x * x\nx between 0 and 1')), null);
});

test('a certificate is refused when its point breaks an equation or a strict rule', () => {
  const sheet = 'maximize y\ny <= 10\ny < x * x + 10.5\nx between -5 and 5';
  const M = build(sheet);
  const cert = { kind: 'gap', lower: '-10', upper: -10, xUpper: [10, 0], box: { lo: ['10', '-5'], hi: ['10', '5'] } };
  eq(engineSays(M, cert), true);
  const strict = build('maximize y\ny <= 10\ny < x * x + 10\nx between -5 and 5');
  eq(engineSays(strict, cert), false);
  eq(checkCertificate('maximize y\ny <= 10\ny < x * x + 10\nx between -5 and 5', cert).ok, false);
});

test('engine and independent checker refuse a closed lower side that starts above its stated bound', () => {
  const sheet = TIGHT[1];
  const { M, cert } = certOf(sheet);
  eq(engineSays(M, cert), true);
  const c = { ...cert, box: { lo: ['4', cert.box.lo[1]], hi: cert.box.hi } };
  eq(engineSays(M, c), false);
  eq(checkCertificate(sheet, c).ok, false);
});

test('engine and independent checker refuse a point that meets an equation only as an inequality', () => {
  const sheet = 'maximize y\ny <= 10\nx * x = y\nx between -5 and 5';
  const M = build(sheet);
  const cert = { kind: 'gap', lower: '-10', upper: -10, xUpper: [10, 0], box: { lo: ['10', '-5'], hi: ['10', '5'] } };
  eq(engineSays(M, cert), false);
  eq(checkCertificate(sheet, cert).ok, false);
  const good = { ...cert, xUpper: [4, 2], upper: -4, lower: '-10', box: { lo: ['4', '-5'], hi: ['10', '5'] } };
  eq(engineSays(M, good), true);
});

test('engine and independent checker refuse certificates for sheets that use the unknown in a product, a power or a definition', () => {
  const cases = [
    ['maximize y\ny <= 10\ny * x <= 50\nx between 1 and 5', [10, 1]],
    ['maximize y\ny <= 10\ny^2 <= x * x + 100\nx between -5 and 5', [10, 0]],
    ['maximize y\ny <= 10\nw = y * x\nw <= 40\nx between 1 and 5', [10, 4]]
  ];
  for (const [sheet, at] of cases) {
    const M = build(sheet);
    const cert = { kind: 'gap', lower: '-10', upper: -10, xUpper: at, box: { lo: ['10', String(at[1])], hi: ['10', '5'] } };
    eq(engineSays(M, cert), false, sheet);
    eq(checkCertificate(sheet, cert).ok, false, sheet);
  }
});
