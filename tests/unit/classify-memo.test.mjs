import { test, eq } from '../lib/t.mjs';
import { classOf } from '../../src/engine/classify/classify.js';

const counted = () => {
  const box = { reads: 0 };
  const mk = (t, props) => {
    const o = { ...props };
    Object.defineProperty(o, 't', { get() { box.reads++; return t; } });
    return o;
  };
  return { box, mk };
};

const context = () => ({ defs: new Map(), memo: new Map(), value: n => n.v ?? 1 });

test('classOf reads each node once, and a second question about the same tree reads none', () => {
  const { box, mk } = counted();
  let node = mk('mul', { a: mk('num', { v: 2 }), b: mk('var', { slot: 0 }) });
  const parts = [node];
  for (let k = 1; k < 300; k++) {
    node = mk('add', { a: node, b: mk('mul', { a: mk('num', { v: k }), b: mk('var', { slot: k % 7 }) }) });
    parts.push(node);
  }
  const ctx = context();
  eq(classOf(node, ctx), 'affine');
  const first = box.reads;
  eq(first <= 5 * 300, true);
  box.reads = 0;
  eq(classOf(node, ctx), 'affine');
  eq(classOf(parts[150], ctx), 'affine');
  eq(classOf(parts[10], ctx), 'affine');
  eq(box.reads, 0);
});

test('classOf keeps the class of every kind of node', () => {
  const ctx = context();
  const num = v => ({ t: 'num', v });
  const x = { t: 'var', slot: 0 };
  eq(classOf(num(3), ctx), 'constant');
  eq(classOf({ t: 'add', a: x, b: num(1) }, ctx), 'affine');
  eq(classOf({ t: 'mul', a: x, b: x }, ctx), 'quadratic');
  eq(classOf({ t: 'pow', a: x, b: num(3) }, ctx), 'polynomial');
  eq(classOf({ t: 'call', fn: 'abs', args: [x] }, ctx), 'nonsmooth');
  eq(classOf({ t: 'call', fn: 'sqrt', args: [x] }, ctx), 'smooth');
});

test('classOf uses the memo of each context separately', () => {
  const node = { t: 'ref', slot: 5 };
  const withDef = context();
  withDef.defs.set(5, { ast: { t: 'mul', a: { t: 'var', slot: 0 }, b: { t: 'var', slot: 1 } } });
  eq(classOf(node, withDef), 'quadratic');
  eq(classOf(node, context()), 'affine');
});
