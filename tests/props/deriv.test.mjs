import { test, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { jacobian } from '../../src/engine/eval/forward.js';
import { gradient } from '../../src/engine/eval/reverse.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NUMS = ['1', '2', '3', '0.5', '4', '1.5'];
const NAMES = ['x', 'y', 'z'];
const pick = (r, a) => a[Math.floor(r() * a.length)];

function expr(r, d, smooth) {
  if (d <= 0 || r() < 0.25) return r() < 0.4 ? pick(r, NUMS) : pick(r, NAMES);
  const k = r();
  if (k < 0.18) return expr(r, d - 1, smooth) + ' + ' + expr(r, d - 1, smooth);
  if (k < 0.3) return expr(r, d - 1, smooth) + ' - ' + expr(r, d - 1, smooth);
  if (k < 0.5) return '(' + expr(r, d - 1, smooth) + ') * (' + expr(r, d - 1, smooth) + ')';
  if (k < 0.6) return '(' + expr(r, d - 1, smooth) + ') / (1 + ' + pick(r, NAMES) + ' ^ 2)';
  if (k < 0.7) return pick(r, NAMES) + ' ^ ' + pick(r, ['2', '3', '0.5', '1.5', 'y', 'z']);
  if (k < 0.76) return '-(' + expr(r, d - 1, smooth) + ')';
  if (k < 0.8) return '(' + expr(r, d - 1, smooth) + ')%';
  const fns = smooth ? ['sqrt', 'exp', 'sin', 'cos', 'atan'] : ['sqrt', 'exp', 'sin', 'abs', 'min', 'max', 'atan', 'floor'];
  const f = pick(r, fns);
  const arg = f === 'sqrt' ? '1 + (' + expr(r, d - 1, smooth) + ') ^ 2' : expr(r, d - 1, smooth);
  return (f === 'min' || f === 'max') ? f + '(' + arg + ', ' + expr(r, d - 1, smooth) + ')' : f + '(' + arg + ')';
}

const POINTS = [[1.3, 2.1, 0.7], [2.2, 0.9, 1.6], [0.8, 1.7, 2.4]];

function setup(text) {
  const m = build('vary x, y, z\n' + text + ' <= 0');
  return m.err >= 0 ? null : m;
}

const close = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol * (1 + Math.abs(b[i])));

test('P-deriv: forward and reverse gradients agree within 1e-12 on 3000 random expressions', () => {
  const r = rng(0xD3A1);
  let checked = 0;
  for (let i = 0; i < 3000; i++) {
    const text = expr(r, 1 + Math.floor(r() * 4), false);
    const m = setup(text);
    if (!m) continue;
    for (const p of POINTS) {
      const f = jacobian(m, p).of(m.cons[0].la), g = gradient(m, p, m.cons[0].la);
      if (!Number.isFinite(f.v) || !Array.from(f.g).every(Number.isFinite) || !g.g.every(Number.isFinite)) continue;
      checked++;
      ok(Math.abs(f.v - g.v) <= 1e-12 * (1 + Math.abs(g.v)), 'values of ' + text);
      ok(close(Array.from(f.g), g.g, 1e-12), 'gradients of ' + text + ' at ' + p + ': ' + Array.from(f.g) + ' vs ' + g.g);
    }
  }
  ok(checked > 4000, 'checked ' + checked);
});

test('P-deriv: both match central differences within 1e-5 at smooth points on 2000 random expressions', () => {
  const r = rng(0xFD15);
  let checked = 0;
  for (let i = 0; i < 2000; i++) {
    const text = expr(r, 1 + Math.floor(r() * 4), true);
    const m = setup(text);
    if (!m) continue;
    const f = p => m.cons[0].l(m.run(p));
    for (const p of POINTS) {
      const g = gradient(m, p, m.cons[0].la);
      const h = 1e-5, fd = p.map((_, k) => { const a = p.slice(), b = p.slice(); a[k] += h; b[k] -= h; return (f(a) - f(b)) / (2 * h); });
      const scale = Math.max(1, ...g.g.map(Math.abs));
      if (!fd.every(Number.isFinite) || !g.g.every(Number.isFinite) || scale > 1e6) continue;
      checked++;
      ok(g.g.every((v, k) => Math.abs(v - fd[k]) <= 1e-5 * scale + 1e-7), 'reverse of ' + text + ' at ' + p + ': ' + g.g + ' vs ' + fd);
      ok(close(Array.from(jacobian(m, p).of(m.cons[0].la).g), fd, 1e-4 * scale), 'forward of ' + text);
    }
  }
  ok(checked > 3000, 'checked ' + checked);
});
