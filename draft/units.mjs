import { q, add, sub, mul, div, cmp } from './exact.mjs';

const one = q(1n);
const base = dim => ({ scale: one, dim: new Map([[dim, one]]) });
const scaled = (unit, n, d = 1n) => ({ scale: mul(unit.scale, q(n, d)), dim: new Map(unit.dim) });
const m = base('length'), kg = base('mass'), s = base('time');
const table = new Map([
  ['m', m], ['km', scaled(m, 1000n)], ['cm', scaled(m, 1n, 100n)], ['mm', scaled(m, 1n, 1000n)],
  ['kg', kg], ['g', scaled(kg, 1n, 1000n)], ['mg', scaled(kg, 1n, 1000000n)],
  ['s', s], ['min', scaled(s, 60n)], ['h', scaled(s, 3600n)], ['day', scaled(s, 86400n)],
  ['USD', base('USD')], ['EUR', base('EUR')], ['GBP', base('GBP')]
]);
export function unitFor(symbol) {
  const unit = table.get(symbol);
  return unit ? { scale: { ...unit.scale }, dim: new Map([...unit.dim].map(([k, v]) => [k, { ...v }])) } : null;
}
export function dimensions(a, b, divide = false) {
  const out = new Map(a), zero = q(0n);
  for (const [k, exp] of b) {
    const p = (divide ? sub : add)(out.get(k) ?? zero, exp);
    if (p.n === 0n) out.delete(k);
    else out.set(k, p);
  }
  return out;
}
export function sameDimension(a, b) {
  return a.size === b.size && [...a].every(([k, v]) => b.has(k) && cmp(v, b.get(k)) === 0);
}
export function poweredDimensions(dim, exponent) {
  return new Map([...dim].map(([k, e]) => [k, mul(e, exponent)]).filter(([, e]) => e.n !== 0n));
}
export function quantity(value, unit) { return { base: mul(value, unit.scale), dim: new Map(unit.dim) }; }
export function convert(value, unit) {
  return sameDimension(value.dim, unit.dim) ? div(value.base, unit.scale) : null;
}
export function combineQuantity(a, b, op) {
  if (op === '*' || op === '/') {
    return { base: (op === '*' ? mul : div)(a.base, b.base), dim: dimensions(a.dim, b.dim, op === '/') };
  }
  if ((op !== '+' && op !== '-') || !sameDimension(a.dim, b.dim)) return null;
  return { base: (op === '+' ? add : sub)(a.base, b.base), dim: new Map(a.dim) };
}
