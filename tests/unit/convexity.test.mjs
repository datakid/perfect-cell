import { test, eq } from '../lib/t.mjs';
import { iv } from '../../src/engine/num/interval.js';
import { analyse, convexSheet } from '../../src/engine/classify/convexity.js';

const at = { s: [0, 0], line: 0 };
const num = v => ({ t: 'num', v, ...at });
const v = slot => ({ t: 'var', slot, ...at });
const ref = slot => ({ t: 'ref', slot, ...at });
const un = (t, a) => ({ t, a, ...at });
const bin = (t, a, b) => ({ t, a, b, ...at });
const call = (fn, ...args) => ({ t: 'call', fn, args, ...at });
const model = (extra = {}) => ({ unk: [0, 1], defs: new Map(), ints: [], cons: [], obj: null, ...extra });
const def = (slot, node) => ({ slot, node, line: 0 });
const mdefs = defs => new Map(defs.map(d => [d.slot, d]));

const free = [iv(-10, 10), iv(-10, 10)];
const positive = [iv(1, 10), iv(0, 10)];
const kind = (node, box = free, m = model()) => analyse(node, m, box).curv;

const x = v(0), y = v(1);
const sq = a => bin('pow', a, num(2));

test('constants and unknowns are affine, with the sign read from the box', () => {
  eq(analyse(num(3), model(), free), { curv: 'affine', sign: 'pos' });
  eq(analyse(num(-3), model(), free), { curv: 'affine', sign: 'neg' });
  eq(analyse(x, model(), free), { curv: 'affine', sign: 'any' });
  eq(analyse(x, model(), positive), { curv: 'affine', sign: 'pos' });
  eq(analyse(un('neg', x), model(), positive), { curv: 'affine', sign: 'neg' });
  eq(analyse(call('sqrt', num(-1)), model(), free).sign, 'any');
});

const konst = key => ({ t: 'konst', key, ...at });
const nearOne = call('asin', bin('add', num(0.5), num(0.5)));
const nearZero = call('sqrt', bin('sub', num(0.1), num(0.1)));

test('sign is read from the box including its zero edges, and doubt hides it', () => {
  eq(analyse(x, model(), [iv(0, 5), iv(0, 5)]).sign, 'pos');
  eq(analyse(x, model(), [iv(-5, 0), iv(0, 5)]).sign, 'neg');
  eq(analyse(x, model(), [iv(0, 0), iv(0, 5)]).sign, 'pos');
  eq(analyse(call('sqrt', x), model(), [iv(-1, 4), iv(0, 1)]).sign, 'any');
  eq(analyse(call('sqrt', x), model(), [iv(1, 4), iv(0, 1)]).sign, 'pos');
});

test('named constants and mixed calls are classified correctly', () => {
  eq(kind(konst('pi')), 'affine');
  eq(kind(bin('mul', konst('pi'), sq(x))), 'convex');
  eq(kind(bin('mul', konst('e'), un('neg', sq(x)))), 'concave');
  eq(kind(call('max', num(1), x)), 'convex');
  eq(kind(call('min', num(1), x)), 'concave');
  eq(kind(call('abs', num(-2))), 'affine');
  eq(kind(bin('mul', un('pct', num(50)), sq(x))), 'convex');
  eq(kind(bin('mul', un('neg', un('pct', num(50))), sq(x))), 'concave');
});

test('a constant that may be zero scales by its sign, a doubtful constant never does', () => {
  const nonneg = call('abs', nearZero);
  eq(kind(bin('mul', nonneg, sq(x))), 'unknown');
  eq(kind(bin('mul', call('abs', bin('sub', num(0.1), num(0.1))), sq(x))), 'convex');
  eq(kind(bin('mul', un('neg', call('abs', bin('sub', num(0.1), num(0.1)))), sq(x))), 'concave');
  eq(kind(bin('mul', nearOne, sq(x))), 'unknown');
  eq(kind(bin('mul', sq(x), nearOne)), 'unknown');
  eq(kind(bin('div', sq(x), nearOne)), 'unknown');
  eq(kind(bin('mul', nearZero, sq(x))), 'unknown');
  eq(kind(bin('div', sq(x), nearZero)), 'unknown');
  eq(kind(bin('mul', call('max', num(2), num(3)), sq(x))), 'convex');
});

test('exponents must be known constants', () => {
  const pointBox = [iv(1, 10), iv(2, 2)];
  eq(kind(bin('pow', x, y), pointBox), 'unknown');
  const wobble = bin('sub', bin('mul', num(1e6), num(1.5)), bin('mul', num(1e6), num(1.5)));
  eq(kind(bin('pow', x, bin('add', wobble, num(0.5))), positive), 'unknown');
  eq(kind(bin('pow', x, bin('div', num(1), num(2))), positive), 'concave');
  eq(kind(bin('pow', x, num(1 + 2 ** -52)), positive), 'convex');
  eq(kind(bin('pow', x, call('max', num(0), num(2)))), 'convex');
});

test('sums keep or lose curvature', () => {
  eq(kind(bin('add', x, y)), 'affine');
  eq(kind(bin('add', sq(x), y)), 'convex');
  eq(kind(bin('add', sq(x), sq(y))), 'convex');
  eq(kind(bin('sub', y, sq(x))), 'concave');
  eq(kind(bin('sub', sq(x), sq(y))), 'unknown');
  eq(kind(bin('add', un('neg', sq(x)), un('neg', sq(y)))), 'concave');
  eq(kind(bin('add', sq(x), un('neg', sq(y)))), 'unknown');
  eq(kind(bin('add', sq(x), bin('mul', x, y))), 'unknown');
});

test('scaling by a constant keeps, flips or loses curvature by its sign', () => {
  eq(kind(bin('mul', num(3), sq(x))), 'convex');
  eq(kind(bin('mul', sq(x), num(3))), 'convex');
  eq(kind(bin('mul', num(-3), sq(x))), 'concave');
  eq(kind(bin('mul', num(0), sq(x))), 'affine');
  eq(kind(bin('mul', num(5), x)), 'affine');
  eq(kind(bin('mul', bin('sub', num(1), num(2)), sq(x))), 'concave');
  eq(kind(bin('mul', bin('sub', num(1), num(1)), sq(x))), 'unknown');
  eq(kind(bin('mul', num(3), call('sin', x))), 'unknown');
  eq(kind(un('pct', sq(x))), 'convex');
  eq(kind(un('neg', sq(x))), 'concave');
  eq(kind(un('neg', un('neg', sq(x)))), 'convex');
});

test('division by a constant scales, anything else is unknown', () => {
  eq(kind(bin('div', sq(x), num(2))), 'convex');
  eq(kind(bin('div', sq(x), num(-2))), 'concave');
  eq(kind(bin('div', sq(x), num(0))), 'unknown');
  eq(kind(bin('div', x, num(4))), 'affine');
  eq(kind(bin('div', num(1), x), positive), 'unknown');
  eq(kind(bin('div', x, y), positive), 'unknown');
});

test('products of two unknown expressions are unknown', () => {
  eq(kind(bin('mul', x, y)), 'unknown');
  eq(kind(bin('mul', x, x)), 'unknown');
  eq(kind(bin('mul', sq(x), sq(y))), 'unknown');
});

test('powers', () => {
  eq(kind(sq(x)), 'convex');
  eq(kind(bin('pow', x, num(4))), 'convex');
  eq(kind(bin('pow', bin('add', x, num(1)), num(6))), 'convex');
  eq(kind(bin('pow', x, num(0))), 'affine');
  eq(kind(bin('pow', x, num(1))), 'affine');
  eq(kind(bin('pow', sq(x), num(1))), 'convex');
  eq(kind(bin('pow', un('neg', sq(x)), num(1))), 'concave');
  eq(kind(bin('pow', x, num(3))), 'unknown');
  eq(kind(bin('pow', x, num(3)), positive), 'convex');
  eq(kind(bin('pow', x, num(1.5)), free), 'unknown');
  eq(kind(bin('pow', x, num(1.5)), positive), 'convex');
  eq(kind(bin('pow', x, num(0.5)), positive), 'concave');
  eq(kind(bin('pow', x, num(0.5)), free), 'unknown');
  eq(kind(bin('pow', x, un('neg', num(1))), positive), 'unknown');
  eq(kind(bin('pow', x, un('neg', num(2))), positive), 'unknown');
  eq(kind(bin('pow', x, y), positive), 'unknown');
  eq(kind(bin('pow', sq(x), num(2))), 'unknown');
  eq(kind(bin('pow', sq(x), num(0.5)), positive), 'unknown');
  eq(kind(bin('pow', num(2), x)), 'unknown');
  eq(kind(bin('pow', num(2), num(3))), 'affine');
});

test('exp, ln, sqrt, abs follow their rules and need the box to allow them', () => {
  eq(kind(call('exp', bin('add', x, y))), 'convex');
  eq(kind(call('exp', sq(x))), 'unknown');
  eq(kind(call('ln', x), positive), 'concave');
  eq(kind(call('ln', x), free), 'unknown');
  eq(kind(call('ln', x), [iv(0, 5), iv(0, 5)]), 'unknown');
  eq(kind(call('ln', sq(x)), positive), 'unknown');
  eq(kind(call('sqrt', x), [iv(0, 5), iv(0, 5)]), 'concave');
  eq(kind(call('sqrt', x), free), 'unknown');
  eq(kind(call('sqrt', sq(x)), positive), 'unknown');
  eq(kind(call('abs', bin('sub', x, y))), 'convex');
  eq(kind(call('abs', sq(x))), 'unknown');
  eq(kind(call('sin', x)), 'unknown');
  eq(kind(call('log', x), positive), 'unknown');
  eq(kind(call('atan', x)), 'unknown');
});

test('max and min of suitable arguments', () => {
  eq(kind(call('max', sq(x), y)), 'convex');
  eq(kind(call('max', x, y)), 'convex');
  eq(kind(call('max', x, un('neg', sq(y)))), 'unknown');
  eq(kind(call('min', un('neg', sq(x)), y)), 'concave');
  eq(kind(call('min', x, y)), 'concave');
  eq(kind(call('min', sq(x), y)), 'unknown');
  eq(kind(call('max', sq(x))), 'convex');
});

test('calls on constants are constant', () => {
  eq(kind(call('sin', num(1))), 'affine');
  eq(kind(call('max', num(1), num(2))), 'affine');
  eq(kind(call('ln', call('exp', num(2)))), 'affine');
  eq(kind(call('sin', bin('add', num(1), num(2)))), 'affine');
});

test('definitions are followed through refs and shared', () => {
  const m = model({ defs: mdefs([def(2, sq(x)), def(3, bin('add', ref(2), y)), def(4, num(7)), def(5, bin('mul', x, y))]) });
  eq(kind(ref(2), free, m), 'convex');
  eq(kind(ref(3), free, m), 'convex');
  eq(kind(bin('add', ref(2), ref(3)), free, m), 'convex');
  eq(kind(bin('sub', ref(2), ref(3)), free, m), 'unknown');
  eq(kind(bin('mul', ref(4), ref(2)), free, m), 'convex');
  eq(kind(bin('mul', un('neg', ref(4)), ref(2)), free, m), 'concave');
  eq(kind(ref(5), free, m), 'unknown');
  eq(kind(call('exp', ref(3)), free, m), 'unknown');
  eq(kind(call('exp', bin('add', ref(4), y)), free, m), 'convex');
});

function sheet(parts) {
  return model({ defs: new Map(), ...parts });
}

test('a convex sheet needs a convex goal for minimise and a concave goal for maximise', () => {
  const lp = sheet({ obj: { sign: 1, node: bin('add', x, y), line: 0, label: 'x + y' } });
  eq(convexSheet(lp, free), { convex: true, reasons: [] });
  eq(convexSheet(sheet({ obj: { sign: 1, node: sq(x) } }), free).convex, true);
  eq(convexSheet(sheet({ obj: { sign: -1, node: sq(x) } }), free), { convex: false, reasons: ['goal is not concave'] });
  eq(convexSheet(sheet({ obj: { sign: -1, node: un('neg', sq(x)) } }), free).convex, true);
  eq(convexSheet(sheet({ obj: { sign: 1, node: un('neg', sq(x)) } }), free), { convex: false, reasons: ['goal is not convex'] });
  eq(convexSheet(sheet({ obj: { sign: 1, node: call('sin', x) } }), free).convex, false);
  eq(convexSheet(sheet({}), free).convex, true);
});

test('rules must be convex <= concave, concave >= convex, or affine equalities', () => {
  const con = (op, l, r) => ({ op, l, r, line: 0 });
  eq(convexSheet(sheet({ cons: [con('<', sq(x), num(4))] }), free).convex, true);
  eq(convexSheet(sheet({ cons: [con('<', num(4), sq(x))] }), free), { convex: false, reasons: ['rule 1 is not convex'] });
  eq(convexSheet(sheet({ cons: [con('>', num(4), sq(x))] }), free).convex, true);
  eq(convexSheet(sheet({ cons: [con('>', sq(x), num(4))] }), free).convex, false);
  eq(convexSheet(sheet({ cons: [con('<', sq(x), call('sqrt', y))] }), [iv(-5, 5), iv(0, 5)]).convex, true);
  eq(convexSheet(sheet({ cons: [con('>', call('sqrt', y), sq(x))] }), [iv(-5, 5), iv(0, 5)]).convex, true);
  eq(convexSheet(sheet({ cons: [con('=', bin('add', x, y), num(3))] }), free).convex, true);
  eq(convexSheet(sheet({ cons: [con('=', sq(x), num(3))] }), free).convex, false);
  eq(convexSheet(sheet({ cons: [con('=', num(3), sq(y))] }), free).convex, false);
  eq(convexSheet(sheet({ cons: [con('<', x, y), con('<', sq(x), num(2)), con('<', num(1), sq(y))] }), free).reasons, ['rule 3 is not convex']);
});

test('whole numbers rule convexity out', () => {
  eq(convexSheet(sheet({ ints: [0], obj: { sign: 1, node: x } }), free), { convex: false, reasons: ['whole numbers'] });
  const both = convexSheet(sheet({ ints: [0], obj: { sign: -1, node: sq(x) } }), free);
  eq(both.reasons, ['whole numbers', 'goal is not concave']);
});
