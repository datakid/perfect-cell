import { test, eq, ok, throws } from '../lib/t.mjs';
import { ZERO_DIM, dimAdd, convertFactor, inferUnits } from '../../src/engine/model/units.js';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const at = { s: [0, 0] };
const num = (v, line = 1) => ({ t: 'num', v, line, ...at });
const v = (slot, line = 1) => ({ t: 'var', slot, line, ...at });
const bin = (t, a, b, line = 1) => ({ t, a, b, line, ...at });
const unit = (a, text, line = 1) => ({ t: 'unit', a, unit: text, line, ...at });
const con = (l, r, line, op = '=') => ({ op, l, r, line });
const model = ({ unk, cons }) => ({ unk, defs: new Map(), cons, obj: null, ints: [] });

test('a dimension vector with text that is not a number is refused by name', () => {
  throws(() => dimAdd(ZERO_DIM, ['x', '0', '0', '0', '0', '0']), /not a number/);
  throws(() => dimAdd(ZERO_DIM, ['', '0', '0', '0', '0', '0']), /not a number/);
});

test('an unknown unit inside a product is named on its own, on either side of a conversion', () => {
  eq(convertFactor('m*furlong', 'm'), { ok: false, error: 'UNKNOWN_UNIT', unit: 'furlong' });
  eq(convertFactor('m', 'kg*zorp'), { ok: false, error: 'UNKNOWN_UNIT', unit: 'zorp' });
  eq(convertFactor('zorp', 'quux'), { ok: false, error: 'UNKNOWN_UNIT', unit: 'zorp' });
});

test('an exponent that is not a plain number is never read, whichever side is unknown', () => {
  for (const exponent of [bin('add', v(1), num(1)), bin('add', num(1), v(1)), bin('mul', v(1), num(2)), bin('sub', num(2), v(1)), bin('div', v(1), num(2)), bin('div', num(2), v(1))]) {
    const m = model({ unk: [0, 1], cons: [con(v(0), bin('pow', unit(num(3), 'm'), exponent), 1)] });
    let r;
    try { r = inferUnits(m); } catch (e) { r = { threw: e.message }; }
    ok(!r.threw, 'threw ' + r.threw);
    ok(r.error, 'the exponent should be refused');
  }
});

test('an exponent built from plain numbers is read exactly', () => {
  const exponent = bin('div', bin('add', num(1), num(2)), num(3));
  const m = model({ unk: [0], cons: [con(v(0), bin('pow', unit(num(5), 'm'), exponent), 1)] });
  const r = inferUnits(m);
  eq(r.error, null);
  eq(r.dims.get(0), ['1', '0', '0', '0', '0', '0']);
});

test('rounding a quantity rounds in the unit it prints in', () => {
  const printed = text => {
    const M = build(text);
    return lineViews(M, solve(M)).map(v => v.shown + ' ' + v.unit);
  };
  eq(printed('x = round(1.26 km)'), ['1 km']);
  eq(printed('x = floor(2.7 days)'), ['2 day']);
  eq(printed('x = ceil(90 min) to h'), ['1.5 h']);
  eq(printed('x = 3 m^-1'), ['3 1/m']);
});
