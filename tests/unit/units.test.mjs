import { test, eq, ok, throws } from '../lib/t.mjs';
import {
  DIMENSIONS, UNITS, ZERO_DIM, dimension, dimAdd, dimSub, dimScale, dimEqual, dimIsZero, formatDim, unitSymbols, unitEntry,
  parseUnit, convertFactor, createDimensionSystem, inferUnits
} from '../../src/engine/model/units.js';

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const TABLE = [
  ['m', 'metre', { L: 1 }, 1], ['km', 'kilometre', { L: 1 }, 1000], ['cm', 'centimetre', { L: 1 }, 0.01], ['mm', 'millimetre', { L: 1 }, 0.001],
  ['inch', 'inch', { L: 1 }, 0.0254], ['ft', 'foot', { L: 1 }, 0.3048], ['yd', 'yard', { L: 1 }, 0.9144], ['mi', 'mile', { L: 1 }, 1609.344],
  ['kg', 'kilogram', { M: 1 }, 1], ['g', 'gram', { M: 1 }, 0.001], ['mg', 'milligram', { M: 1 }, 1e-6], ['t', 'tonne', { M: 1 }, 1000],
  ['lb', 'pound', { M: 1 }, 0.45359237], ['oz', 'ounce', { M: 1 }, 0.028349523125],
  ['s', 'second', { T: 1 }, 1], ['ms', 'millisecond', { T: 1 }, 0.001], ['min', 'minute', { T: 1 }, 60], ['h', 'hour', { T: 1 }, 3600],
  ['hr', 'hour', { T: 1 }, 3600], ['day', 'day', { T: 1 }, 86400], ['days', 'day', { T: 1 }, 86400], ['week', 'week', { T: 1 }, 604800], ['weeks', 'week', { T: 1 }, 604800],
  ['L', 'litre', { L: 3 }, 0.001], ['mL', 'millilitre', { L: 3 }, 1e-6],
  ['$', 'US dollar', { USD: 1 }, 1], ['USD', 'US dollar', { USD: 1 }, 1], ['€', 'euro', { EUR: 1 }, 1], ['EUR', 'euro', { EUR: 1 }, 1], ['£', 'pound sterling', { GBP: 1 }, 1], ['GBP', 'pound sterling', { GBP: 1 }, 1]
];

const frac = text => {
  const [n, d] = text.includes('/') ? text.split('/').map(BigInt) : [BigInt(text), 1n];
  return Number(n) / Number(d);
};

test('the unit table is exactly the one in the contract', () => {
  eq(unitSymbols().length, TABLE.length);
  for (const [symbol, name, dim, factor] of TABLE) {
    const u = unitEntry(symbol);
    ok(u, symbol);
    eq(u.name, name, symbol);
    eq(u.dim, dimension(dim), symbol);
    ok(Math.abs(frac(u.factor) - factor) <= 1e-15 * factor, symbol + ' ' + u.factor);
  }
  eq(unitEntry('h'), unitEntry('hr'));
  eq(unitEntry('day'), unitEntry('days'));
  eq(unitEntry('$'), unitEntry('USD'));
  eq(unitEntry('nope'), null);
  eq(unitEntry('K'), null);
  eq(unitEntry('month'), null);
  eq(UNITS.get('mi').factor, '201168/125');
  eq(UNITS.get('lb').factor, '45359237/100000000');
  eq(UNITS.get('mg').factor, '1/1000000');
});

test('dimension vectors and their algebra', () => {
  eq(DIMENSIONS, ['L', 'M', 'T', 'USD', 'EUR', 'GBP']);
  eq(dimension({ L: 1, T: -2 }), ['1', '0', '-2', '0', '0', '0']);
  eq(dimension({ L: '2/4' }), ['1/2', '0', '0', '0', '0', '0']);
  throws(() => dimension({ K: 1 }), /Unknown dimension/);
  const v = dimension({ L: 1, T: -1 }), a = dimension({ L: 1, T: -2 });
  eq(dimAdd(v, a), dimension({ L: 2, T: -3 }));
  eq(dimSub(v, a), dimension({ T: 1 }));
  eq(dimScale(a, '1/2'), dimension({ L: '1/2', T: -1 }));
  eq(dimScale(a, '-2'), dimension({ L: -2, T: 4 }));
  ok(dimEqual(dimension({ L: '1/2' }), dimension({ L: '2/4' })));
  ok(!dimEqual(v, a));
  ok(!dimEqual(dimension({ L: '1/2' }), dimension({ L: '1/3' })));
  ok(dimEqual(dimension({ L: '3/6' }), dimension({ L: '1/2' })));
  ok(dimIsZero(ZERO_DIM) && dimIsZero(dimSub(v, v)) && !dimIsZero(v));
  eq(dimScale(v, '0'), [...ZERO_DIM]);
});

test('units are parsed with exact factors and dimensions', () => {
  const p = text => parseUnit(text);
  eq(p('m').dim, dimension({ L: 1 }));
  eq(p('km/h').factor, '5/18');
  eq(p('km/h').dim, dimension({ L: 1, T: -1 }));
  eq(p('m/s^2').dim, dimension({ L: 1, T: -2 }));
  eq(p('kg*m/s^2').dim, dimension({ M: 1, L: 1, T: -2 }));
  eq(p('kg*m/s^2').factor, '1');
  eq(p('$/h').dim, dimension({ USD: 1, T: -1 }));
  eq(p('$/h').factor, '1/3600');
  eq(p('mi/h').factor, '1397/3125');
  eq(p('m^2').dim, dimension({ L: 2 }));
  eq(p('s^-2').dim, dimension({ T: -2 }));
  eq(p('s^-2').factor, '1');
  eq(p('min^2').factor, '3600');
  eq(p('L/min').factor, '1/60000');
  eq(p('ft*lb').dim, dimension({ L: 1, M: 1 }));
  eq(p('m / s').dim, dimension({ L: 1, T: -1 }));
  eq(p('m*kg').parts, [{ symbol: 'm', exponent: 1 }, { symbol: 'kg', exponent: 1 }]);
  eq(p('hr').parts[0].symbol, 'h');
  eq(p('€/kg').dim, dimension({ EUR: 1, M: -1 }));
  eq(p('m/s*kg').dim, dimension({ L: 1, T: -1, M: 1 }));
  ok(Math.abs(p('km/h').value - 5 / 18) < 1e-16);
  eq(p('  km/h  ').factor, '5/18');
  eq(p('\tm\n').dim, dimension({ L: 1 }));
});

test('bad unit text is rejected with a position', () => {
  eq(parseUnit(''), { ok: false, error: 'SYNTAX', at: 0 });
  eq(parseUnit('  ').ok, false);
  eq(parseUnit('m s'), { ok: false, error: 'SYNTAX', at: 0 });
  eq(parseUnit('xyz'), { ok: false, error: 'UNKNOWN_UNIT', at: 0, unit: 'xyz' });
  eq(parseUnit('m/xyz'), { ok: false, error: 'UNKNOWN_UNIT', at: 1, unit: 'xyz' });
  eq(parseUnit('*m').error, 'SYNTAX');
  eq(parseUnit('m*').error, 'SYNTAX');
  eq(parseUnit('m//s').error, 'SYNTAX');
  eq(parseUnit('m^'), { ok: false, error: 'SYNTAX', at: 1 });
  eq(parseUnit('m^x').error, 'SYNTAX');
  eq(parseUnit('m^2.5').error, 'SYNTAX');
  eq(parseUnit('month').error, 'UNKNOWN_UNIT');
  eq(parseUnit('K').error, 'UNKNOWN_UNIT');
});

test('dimensions print as SI symbols with currency first', () => {
  eq(formatDim(parseUnit('m/s').dim), 'm/s');
  eq(formatDim(parseUnit('kg*m/s^2').dim), 'kg*m/s^2');
  eq(formatDim(parseUnit('$/h').dim), '$/s');
  eq(formatDim(ZERO_DIM), '');
  eq(formatDim(dimension({ USD: 1, L: 1 })), '$*m');
  eq(formatDim(dimension({ EUR: 1, GBP: 1, M: 1 })), '€*£*kg');
  eq(formatDim(dimension({ T: -1 })), '1/s');
  eq(formatDim(dimension({ T: -2 })), '1/s^2');
  eq(formatDim(dimension({ L: 3 })), 'm^3');
  eq(formatDim(dimension({ L: '1/2' })), 'm^(1/2)');
  eq(formatDim(dimension({ L: '-3/2' })), '1/m^(3/2)');
  eq(formatDim(dimension({ L: 1, M: -1, T: -1 })), 'm/kg/s');
});

test('printing then parsing a dimension gives the same dimension', () => {
  const rand = rng(5);
  let checked = 0;
  for (let n = 0; n < 300; n++) {
    const d = dimension({ L: Math.floor(rand() * 7) - 3, M: Math.floor(rand() * 5) - 2, T: Math.floor(rand() * 7) - 3, USD: Math.floor(rand() * 3) - 1, EUR: Math.floor(rand() * 3) - 1, GBP: Math.floor(rand() * 3) - 1 });
    const text = formatDim(d);
    if (!text || text.startsWith('1/')) continue;
    const back = parseUnit(text);
    ok(back.ok, text);
    ok(dimEqual(back.dim, d), text);
    eq(formatDim(back.dim), text);
    checked++;
  }
  ok(checked > 50);
});

test('conversion factors between units of the same dimension', () => {
  eq(convertFactor('km', 'm').factor, '1000');
  eq(convertFactor('m', 'km').factor, '1/1000');
  eq(convertFactor('h', 's').factor, '3600');
  eq(convertFactor('min', 's').value, 60);
  eq(convertFactor('L', 'mL').factor, '1000');
  eq(convertFactor('km/h', 'm/s').factor, '5/18');
  eq(convertFactor('mi', 'km').factor, '25146/15625');
  ok(Math.abs(convertFactor('mi', 'km').value - 1.609344) < 1e-15);
  eq(convertFactor('lb', 'kg').factor, '45359237/100000000');
  eq(convertFactor('week', 'day').factor, '7');
  eq(convertFactor('m', 'm').factor, '1');
  eq(convertFactor('m', 's'), { ok: false, error: 'DIMENSION', a: 'm', b: 's' });
  eq(convertFactor('m', 'xyz'), { ok: false, error: 'UNKNOWN_UNIT', unit: 'xyz' });
  eq(convertFactor('xyz', 'm').error, 'UNKNOWN_UNIT');
  eq(convertFactor('m/', 'm').error, 'SYNTAX');
  eq(convertFactor('m', 'm/').error, 'SYNTAX');
});

test('a variable pinned by an equation takes the right exponents', () => {
  const s = createDimensionSystem();
  const x = s.variable(), y = s.variable(), z = s.variable(), free = s.variable();
  eq(s.equate([{ v: y, c: '1' }], dimension({ T: -1 })), { ok: true });
  eq(s.dimensionOf(y), dimension({ T: -1 }));
  eq(s.equate([{ v: x, c: '1' }, { v: y, c: '-1' }], dimension({ L: 1 })), { ok: true });
  eq(s.dimensionOf(x), dimension({ L: 1, T: -1 }));
  eq(s.equate([{ v: z, c: '2' }, { v: x, c: '-1' }], ZERO_DIM), { ok: true });
  eq(s.dimensionOf(z), dimension({ L: '1/2', T: '-1/2' }));
  eq(s.dimensionOf(free), [...ZERO_DIM]);
  eq(s.evaluate([{ v: x, c: '1' }, { v: y, c: '1' }], dimension({ M: 1 })), dimension({ L: 1, M: 1, T: -2 }));
  eq(s.evaluate([], dimension({ M: 2 })), dimension({ M: 2 }));
});

test('contradictions and consistent repeats are told apart', () => {
  const s = createDimensionSystem();
  const x = s.variable(), y = s.variable();
  eq(s.equate([{ v: x, c: '1' }], dimension({ L: 1 })).ok, true);
  eq(s.equate([{ v: x, c: '1' }], dimension({ L: 1 })).ok, true);
  eq(s.equate([{ v: x, c: '1' }], dimension({ L: 2 })).ok, false);
  eq(s.equate([], ZERO_DIM).ok, true);
  eq(s.equate([], dimension({ T: 1 })).ok, false);
  eq(s.equate([{ v: x, c: '1' }, { v: y, c: '-1' }], ZERO_DIM).ok, true);
  eq(s.equate([{ v: y, c: '1' }], dimension({ L: 1 })).ok, true);
  eq(s.equate([{ v: y, c: '1' }], dimension({ M: 1 })).ok, false);
  eq(s.dimensionOf(y), dimension({ L: 1 }));
  eq(s.equate([{ v: x, c: '1' }, { v: x, c: '-1' }], ZERO_DIM).ok, true);
});

test('random consistent systems are always accepted, in any order, and a wrong combination is refused', () => {
  const rand = rng(99);
  for (let trial = 0; trial < 150; trial++) {
    const n = 2 + Math.floor(rand() * 4);
    const truth = Array.from({ length: n }, () => dimension({ L: Math.floor(rand() * 5) - 2, M: Math.floor(rand() * 3) - 1, T: Math.floor(rand() * 5) - 2 }));
    const equations = Array.from({ length: 2 + Math.floor(rand() * 5) }, () => {
      const terms = [];
      for (let v = 0; v < n; v++) if (rand() < 0.5) terms.push({ v, c: String(Math.floor(rand() * 5) - 2) });
      let rhs = [...ZERO_DIM];
      for (const t of terms) rhs = dimAdd(rhs, dimScale(truth[t.v], t.c));
      return { terms, rhs };
    });
    const order = equations.map((e, i) => [rand(), i]).sort((a, b) => a[0] - b[0]).map(p => equations[p[1]]);
    const s = createDimensionSystem();
    for (let v = 0; v < n; v++) s.variable();
    for (const e of order) ok(s.equate(e.terms, e.rhs).ok, 'trial ' + trial);
    for (const e of equations) eq(s.evaluate(e.terms, ZERO_DIM), e.rhs);
    if (equations.length >= 2) {
      const [a, b] = equations;
      const merged = [...a.terms, ...b.terms];
      const good = dimAdd(a.rhs, b.rhs);
      ok(s.equate(merged, good).ok, 'a sum of accepted equations is accepted');
      ok(!s.equate(merged, dimAdd(good, dimension({ M: 1 }))).ok, 'a sum with a wrong constant is refused');
    }
  }
});

const at = { s: [0, 0] };
const num = (v, line = 1) => ({ t: 'num', v, line, ...at });
const v = (slot, line = 1) => ({ t: 'var', slot, line, ...at });
const ref = (slot, line = 1) => ({ t: 'ref', slot, line, ...at });
const un = (t, a, line = 1) => ({ t, a, line, ...at });
const bin = (t, a, b, line = 1) => ({ t, a, b, line, ...at });
const call = (fn, line, ...args) => ({ t: 'call', fn, args, line, ...at });
const unit = (a, text, line = 1) => ({ t: 'unit', a, unit: text, line, ...at });
const conv = (a, text, line = 1) => ({ t: 'conv', a, unit: text, line, ...at });
const con = (l, r, line, op = '=') => ({ op, l, r, line });
const model = ({ unk = [0, 1, 2], defs = [], cons = [], obj = null } = {}) => ({ unk, defs: new Map(defs.map(d => [d.slot, d])), cons, obj, ints: [] });

test('speed times time gives a length and fixes the unknown', () => {
  const m = model({ cons: [con(bin('mul', v(0, 1), unit(num(2, 1), 's', 1), 1), unit(num(10, 1), 'm', 1), 1)] });
  const r = inferUnits(m);
  eq(r.error, null);
  eq(r.dims.get(0), dimension({ L: 1, T: -1 }));
  eq(r.dims.get(1), [...ZERO_DIM]);
});

test('Newton second law solves force from mass and acceleration', () => {
  const m = model({
    unk: [0],
    defs: [{ slot: 1, node: unit(num(3, 1), 'kg', 1), line: 1 }, { slot: 2, node: unit(num(9.81, 2), 'm/s^2', 2), line: 2 }],
    cons: [con(v(0, 3), bin('mul', ref(1, 3), ref(2, 3), 3), 3)]
  });
  const r = inferUnits(m);
  eq(r.error, null);
  eq(formatDim(r.dims.get(0)), 'kg*m/s^2');
  eq(formatDim(r.dims.get(1)), 'kg');
  eq(formatDim(r.dims.get(2)), 'm/s^2');
});

test('adding incompatible dimensions is an error at the second use', () => {
  const m = model({
    unk: [0],
    cons: [con(v(0, 1), unit(num(5, 1), 'm', 1), 1), con(bin('add', v(0, 2), unit(num(2, 2), 's', 2), 2), num(7, 2), 2)]
  });
  const r = inferUnits(m);
  eq(r.error.code, 'E_UNIT_MISMATCH');
  eq(r.error.line, 2);
  eq([r.error.a, r.error.b], ['m', 's']);
  eq(r.dims.size, 0);
});

test('the failing line is the later one even if it is listed first', () => {
  const m = model({
    unk: [0],
    cons: [con(v(0, 5), unit(num(1, 5), 's', 5), 5), con(v(0, 2), unit(num(1, 2), 'm', 2), 2)]
  });
  eq(inferUnits(m).error.line, 5);
});

test('a rule that compares different dimensions fails on its own line', () => {
  const m = model({ unk: [0], cons: [con(unit(num(1), 'm', 3), unit(num(1), 'kg', 3), 3, '<')] });
  eq(inferUnits(m).error, { code: 'E_UNIT_MISMATCH', line: 3, a: 'm', b: 'kg' });
});

test('transcendental functions need plain numbers', () => {
  const bad = model({ unk: [0], cons: [con(v(0, 1), unit(num(1, 1), 'm', 1), 1), con(call('sin', 2, v(0, 2)), num(0, 2), 2)] });
  eq(inferUnits(bad).error, { code: 'E_UNIT_FUNCTION', line: 2, fn: 'sin', dim: 'm' });
  const direct = model({ unk: [0], cons: [con(call('exp', 1, unit(num(2, 1), 's', 1)), num(1, 1), 1)] });
  eq(inferUnits(direct).error, { code: 'E_UNIT_FUNCTION', line: 1, fn: 'exp', dim: 's' });
  for (const fn of ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'exp', 'ln', 'log']) {
    eq(inferUnits(model({ unk: [0], cons: [con(call(fn, 1, unit(num(2, 1), 'm', 1)), num(1, 1), 1)] })).error.code, 'E_UNIT_FUNCTION', fn);
  }
  const fine = model({ unk: [0], cons: [con(call('sin', 1, bin('div', unit(num(2, 1), 'm', 1), unit(num(4, 1), 'm', 1), 1)), v(0, 1), 1)] });
  eq(inferUnits(fine).error, null);
  eq(inferUnits(fine).dims.get(0), [...ZERO_DIM]);
});

test('powers and roots', () => {
  const area = model({ unk: [0], cons: [con(v(0, 1), bin('pow', unit(num(3, 1), 'm', 1), num(2, 1), 1), 1)] });
  eq(inferUnits(area).dims.get(0), dimension({ L: 2 }));
  const half = model({ unk: [0], cons: [con(v(0, 1), call('sqrt', 1, unit(num(9, 1), 'm', 1)), 1)] });
  eq(inferUnits(half).dims.get(0), dimension({ L: '1/2' }));
  const root = model({ unk: [0], cons: [con(v(0, 1), call('sqrt', 1, unit(num(9, 1), 'm^2', 1)), 1)] });
  eq(inferUnits(root).dims.get(0), dimension({ L: 1 }));
  const cube = model({ unk: [0], cons: [con(v(0, 1), bin('pow', unit(num(8, 1), 'm', 1), bin('div', num(1, 1), num(3, 1), 1), 1), 1)] });
  eq(inferUnits(cube).error, { code: 'E_UNIT_POWER', line: 1, dim: 'm' });
  const cubeOfCube = model({ unk: [0], cons: [con(v(0, 1), bin('pow', unit(num(8, 1), 'm^3', 1), bin('div', num(1, 1), num(3, 1), 1), 1), 1)] });
  eq(inferUnits(cubeOfCube).dims.get(0), dimension({ L: 1 }));
  const neg = model({ unk: [0], cons: [con(v(0, 1), bin('pow', unit(num(2, 1), 's', 1), un('neg', num(1, 1), 1), 1), 1)] });
  eq(inferUnits(neg).dims.get(0), dimension({ T: -1 }));
  const decimal = model({ unk: [0], cons: [con(v(0, 1), bin('pow', unit(num(4, 1), 'm^2', 1), num(0.5, 1), 1), 1)] });
  eq(inferUnits(decimal).dims.get(0), dimension({ L: 1 }));
});

test('constant exponents are folded exactly, anything else counts as a variable exponent', () => {
  const power = (exponent, base = unit(num(2, 1), 'm', 1)) => inferUnits(model({ unk: [0], cons: [con(v(0, 1), bin('pow', base, exponent, 1), 1)] }));
  eq(power(bin('mul', num(2, 1), num(3, 1), 1)).dims.get(0), dimension({ L: 6 }));
  eq(power(bin('add', num(2, 1), num(3, 1), 1)).dims.get(0), dimension({ L: 5 }));
  eq(power(bin('sub', num(5, 1), num(3, 1), 1)).dims.get(0), dimension({ L: 2 }));
  eq(power(bin('div', num(6, 1), num(3, 1), 1)).dims.get(0), dimension({ L: 2 }));
  eq(power(un('neg', bin('div', num(1, 1), num(2, 1), 1), 1)).dims.get(0), dimension({ L: '-1/2' }));
  eq(power(bin('div', num(1, 1), num(0, 1), 1)).error, { code: 'E_UNIT_POWER', line: 1, dim: 'm' });
  eq(power(num(Infinity, 1)).error, { code: 'E_UNIT_POWER', line: 1, dim: 'm' });
  eq(power(num(Infinity, 1), num(2, 1)).error, null);
  eq(power(unit(num(2, 1), 'm', 1), num(2, 1)).error, { code: 'E_UNIT_POWER', line: 1, dim: 'm' });
  eq(power(unit(num(2, 1), 's', 1), unit(num(2, 1), 'm', 1)).error.code, 'E_UNIT_POWER');
});

test('a variable exponent on a dimensioned base is an error, on plain numbers it is fine', () => {
  const bad = model({ unk: [0, 1], cons: [con(v(1, 1), bin('pow', unit(num(2, 1), 'm', 1), v(0, 1), 1), 1)] });
  eq(inferUnits(bad).error, { code: 'E_UNIT_POWER', line: 1, dim: 'm' });
  const fine = model({ unk: [0, 1], cons: [con(v(1, 1), bin('pow', num(2, 1), v(0, 1), 1), 1)] });
  const r = inferUnits(fine);
  eq(r.error, null);
  eq(r.dims.get(1), [...ZERO_DIM]);
});

test('min, max, abs and rounding keep the dimension, sign drops it', () => {
  const m = model({ unk: [0, 1, 2], cons: [
    con(v(0, 1), call('max', 1, unit(num(1, 1), 'kg', 1), unit(num(2, 1), 'kg', 1)), 1),
    con(v(1, 2), call('abs', 2, unit(num(-1, 2), 'm', 2)), 2),
    con(v(2, 3), call('sign', 3, unit(num(-1, 3), 'm', 3)), 3)
  ] });
  const r = inferUnits(m);
  eq([r.dims.get(0), r.dims.get(1), r.dims.get(2)], [dimension({ M: 1 }), dimension({ L: 1 }), [...ZERO_DIM]]);
  const bad = model({ unk: [0], cons: [con(v(0, 1), call('min', 1, unit(num(1, 1), 'm', 1), unit(num(2, 1), 's', 1)), 1)] });
  eq(inferUnits(bad).error.code, 'E_UNIT_MISMATCH');
  for (const fn of ['floor', 'ceil', 'round']) eq(inferUnits(model({ unk: [0], cons: [con(v(0, 1), call(fn, 1, unit(num(1.5, 1), 'm', 1)), 1)] })).dims.get(0), dimension({ L: 1 }), fn);
});

test('conversion nodes check the target dimension and give the target unit', () => {
  const ok1 = model({ unk: [0], cons: [con(v(0, 1), conv(unit(num(5, 1), 'km', 1), 'm', 1), 1)] });
  eq(inferUnits(ok1).dims.get(0), dimension({ L: 1 }));
  const bad = model({ unk: [0], cons: [con(v(0, 1), conv(unit(num(5, 1), 'km', 1), 's', 1), 1)] });
  eq(inferUnits(bad).error.code, 'E_UNIT_MISMATCH');
});

test('a unit after an expression with an unknown is a mismatch', () => {
  const m = model({ unk: [0], cons: [con(v(0, 1), unit(v(0, 1), 'm', 1), 1)] });
  eq(inferUnits(m).error.code, 'E_UNIT_MISMATCH');
});

test('dates carry the time dimension and if needs equal branches', () => {
  const d = model({ unk: [0], cons: [con(v(0, 1), { t: 'date', days: 20000, line: 1, ...at }, 1)] });
  eq(inferUnits(d).dims.get(0), dimension({ T: 1 }));
  const good = model({ unk: [0], cons: [con(v(0, 1), { t: 'if', op: '<', l: unit(num(1, 1), 'm', 1), r: unit(num(2, 1), 'm', 1), a: unit(num(3, 1), 'kg', 1), b: unit(num(4, 1), 'kg', 1), line: 1, ...at }, 1)] });
  eq(inferUnits(good).dims.get(0), dimension({ M: 1 }));
  const badCond = model({ unk: [0], cons: [con(v(0, 1), { t: 'if', op: '<', l: unit(num(1, 1), 'm', 1), r: unit(num(2, 1), 's', 1), a: num(1, 1), b: num(2, 1), line: 1, ...at }, 1)] });
  eq(inferUnits(badCond).error.code, 'E_UNIT_MISMATCH');
  const badBranch = model({ unk: [0], cons: [con(v(0, 1), { t: 'if', op: '<', l: num(1, 1), r: num(2, 1), a: unit(num(1, 1), 'm', 1), b: unit(num(2, 1), 's', 1), line: 1, ...at }, 1)] });
  eq(inferUnits(badBranch).error.code, 'E_UNIT_MISMATCH');
});

test('unconstrained unknowns are dimensionless and mixed unknowns are solved together', () => {
  const m = model({ unk: [0, 1, 2], cons: [con(bin('div', v(0, 1), v(1, 1), 1), unit(num(3, 1), 'm', 1), 1)] });
  const r = inferUnits(m);
  eq(r.error, null);
  eq(r.dims.get(2), [...ZERO_DIM]);
  eq(dimSub(r.dims.get(0), r.dims.get(1)), dimension({ L: 1 }));
});

test('the objective and definitions are checked even when unused', () => {
  const badDef = model({ unk: [0], defs: [{ slot: 5, node: bin('add', unit(num(1, 1), 'm', 1), unit(num(1, 1), 's', 1), 1), line: 1 }], cons: [con(v(0, 2), num(1, 2), 2)] });
  eq(inferUnits(badDef).error.line, 1);
  eq(inferUnits(badDef).dims.size, 0);
  const badObj = model({ unk: [0], obj: { sign: 1, node: bin('add', unit(num(1, 3), 'm', 3), num(1, 3), 3), line: 3, label: 'x' } });
  eq(inferUnits(badObj).error.code, 'E_UNIT_MISMATCH');
});

test('shared definitions are evaluated once and used consistently', () => {
  const m = model({
    unk: [0],
    defs: [{ slot: 5, node: unit(num(2, 1), 'm', 1), line: 1 }, { slot: 6, node: bin('mul', ref(5, 2), ref(5, 2), 2), line: 2 }],
    cons: [con(v(0, 3), ref(6, 3), 3)]
  });
  const r = inferUnits(m);
  eq(r.dims.get(0), dimension({ L: 2 }));
  eq(r.dims.get(6), dimension({ L: 2 }));
  eq(r.dims.get(5), dimension({ L: 1 }));
});

test('percent and negation keep the dimension', () => {
  const m = model({ unk: [0, 1], cons: [con(v(0, 1), un('pct', unit(num(5, 1), 'kg', 1), 1), 1), con(v(1, 2), un('neg', unit(num(5, 2), 's', 2), 2), 2)] });
  const r = inferUnits(m);
  eq([r.dims.get(0), r.dims.get(1)], [dimension({ M: 1 }), dimension({ T: 1 })]);
});

test('bad trees are reported', () => {
  throws(() => inferUnits(model({ unk: [0], cons: [con({ t: 'name', key: 'q', raw: 'q', line: 1, ...at }, num(1), 1)] })), /Unresolved name q/);
  throws(() => inferUnits(model({ unk: [0], cons: [con({ t: 'list', line: 1, ...at }, num(1), 1)] })), /Unsupported node list/);
});
