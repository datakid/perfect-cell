import { q, cmp, decimal } from './exact.mjs';
import * as I from './interval.mjs';

const view = new DataView(new ArrayBuffer(8));
function exactFloat(x) {
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const e = Number((bits >> 52n) & 0x7ffn), fraction = bits & ((1n << 52n) - 1n);
  const significand = (bits >> 63n ? -1n : 1n) * (fraction + (e ? 1n << 52n : 0n));
  const shift = e ? e - 1075 : -1074;
  return shift >= 0 ? q(significand << BigInt(shift)) : q(significand, 1n << BigInt(-shift));
}
export function encloseLiteral(raw) {
  const f = Number(raw);
  if (!Number.isFinite(f)) return null;
  let exact;
  try { exact = decimal(raw); }
  catch (error) {
    if (error instanceof RangeError || error instanceof SyntaxError) return null;
    throw error;
  }
  const sign = cmp(exactFloat(f), exact);
  if (!sign) return I.point(f);
  const other = sign > 0 ? I.nextDown(f) : I.nextUp(f);
  if (!Number.isFinite(other) || sign * cmp(exactFloat(other), exact) > 0) return null;
  return sign > 0 ? [other, f] : [f, other];
}

const finite = b => b && Number.isFinite(b[0]) && Number.isFinite(b[1]) && b[0] <= b[1];
export function intervalSystem(expressions, names, box, definition = () => null) {
  const lookup = new Map(names.map((name, i) => [name, i]));
  if (lookup.size !== names.length || box.length !== names.length || !box.every(finite)) return null;
  const cache = new Map(), visiting = new Set(), zero = I.point(0), one = I.point(1);
  const zeros = () => names.map(() => zero);
  const pair = (a, b, f) => ({ value: f(a.value, b.value), gradient: a.gradient.map((v, i) => f(v, b.gradient[i])) });
  const multiply = (a, b) => ({ value: I.mul(a.value, b.value), gradient: a.gradient.map((v, i) => I.add(I.mul(v, b.value), I.mul(a.value, b.gradient[i]))) });
  function power(a, e) {
    let r = { value: one, gradient: zeros() };
    while (e > 0) {
      if (e & 1) r = multiply(r,a);
      e >>= 1;
      if (e) a = {value:I.square(a.value),gradient:a.gradient.map(v => I.mul(I.mul(I.point(2),a.value),v))};
    }
    return r;
  }
  function visit(node) {
    if (cache.has(node)) return cache.get(node);
    if (visiting.has(node)) return null;
    visiting.add(node);
    const r = walk(node);
    visiting.delete(node);
    const ok = r && finite(r.value) && r.gradient.every(finite) ? r : null;
    cache.set(node, ok);
    return ok;
  }
  function walk(node) {
    if (node.kind === 'number') return { value: encloseLiteral(node.raw), gradient: zeros() };
    if (node.kind === 'group') return visit(node.arg);
    if (node.kind === 'name') {
      if (lookup.has(node.name)) {
        const i = lookup.get(node.name), gradient = zeros();
        gradient[i] = one;
        return { value: box[i], gradient };
      }
      const d = definition(node.name);
      return d ? visit(d) : null;
    }
    if (node.kind === 'unary') {
      const a = visit(node.arg);
      if (!a) return null;
      if (node.op === '+') return a;
      if (node.op === '-') return { value: I.neg(a.value), gradient: a.gradient.map(I.neg) };
      if (node.op === '%') return { value: I.div(a.value, I.point(100)), gradient: a.gradient.map(x => I.div(x, I.point(100))) };
      return null;
    }
    if (node.kind !== 'binary') return null;
    const a = visit(node.left), b = visit(node.right);
    if (!a || !b) return null;
    if (node.op === '+') return pair(a, b, I.add);
    if (node.op === '-') return pair(a, b, I.sub);
    if (node.op === '*') return multiply(a, b);
    if (node.op === '/') {
      const value = I.div(a.value, b.value);
      if (!value) return null;
      const denom = I.square(b.value);
      return { value, gradient: a.gradient.map((v, i) => I.div(I.sub(I.mul(v, b.value), I.mul(a.value, b.gradient[i])), denom)) };
    }
    if (node.op === '^' && node.right.kind === 'number' && b.value[0] === b.value[1] && Number.isInteger(b.value[0]) && b.value[0] >= 0 && b.value[0] <= 32) return power(a, b.value[0]);
    return null;
  }
  const rows = expressions.map(visit);
  return rows.every(Boolean) ? { values: rows.map(r => r.value), jacobian: rows.map(r => r.gradient) } : null;
}
