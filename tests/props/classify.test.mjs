import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { rank } from '../../src/engine/classify/classify.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NUMS = ['0', '1', '2', '3', '0.5', '10', '4.5', '0.25'];
const NAMES = ['x', 'y', 'z'];
const pick = (r, a) => a[Math.floor(r() * a.length)];

function expr(r, d) {
  if (d <= 0 || r() < 0.25) return r() < 0.4 ? pick(r, NUMS) : pick(r, NAMES);
  const k = r();
  if (k < 0.2) return expr(r, d - 1) + ' + ' + expr(r, d - 1);
  if (k < 0.34) return expr(r, d - 1) + ' - ' + expr(r, d - 1);
  if (k < 0.52) return '(' + expr(r, d - 1) + ') * (' + expr(r, d - 1) + ')';
  if (k < 0.62) return '(' + expr(r, d - 1) + ') / ' + pick(r, ['2', '4', '0.5', 'x', '(y + 1)']);
  if (k < 0.72) return '(' + expr(r, d - 1) + ') ^ ' + pick(r, ['0', '1', '2', '3', '0.5', '-1', 'y']);
  if (k < 0.8) return '-(' + expr(r, d - 1) + ')';
  if (k < 0.86) return '(' + expr(r, d - 1) + ')%';
  return pick(r, ['sqrt', 'abs', 'exp', 'min', 'max', 'sin']) + '(' + expr(r, d - 1) + ')';
}

const POINTS = [[0, 0, 0], [1, 2, 3], [-1.5, 0.25, 4], [3, -2, 1], [0.5, 0.5, -0.5], [2, 1, 0], [7, -3, 0.1]];

test('P-class: whatever is classed constant or affine really is, and the affine form reproduces the values', () => {
  const r = rng(0xC1A55);
  const seen = { constant: 0, affine: 0, other: 0, checked: 0 };
  for (let i = 0; i < 3000; i++) {
    const text = expr(r, 1 + Math.floor(r() * 4));
    const m = build('vary x, y, z\n' + text + ' <= 0');
    if (m.err >= 0) continue;
    const cls = m.classes.cons[0];
    if (rank(cls) > rank('affine')) { seen.other++; continue; }
    const f = m.cons[0].l;
    const at = p => f(m.run(p));
    const vals = POINTS.map(at);
    if (vals.some(v => !Number.isFinite(v))) continue;
    seen.checked++;
    const form = m.affine(m.cons[0].la);
    for (const [k, p] of POINTS.entries()) {
      const pred = form.c0 + [...form.coef].reduce((acc, [j, v]) => acc + v * p[j], 0);
      ok(Math.abs(vals[k] - pred) <= 1e-9 * (1 + Math.abs(pred) + Math.abs(form.c0)), 'form of ' + text + ' at point ' + k + ': ' + vals[k] + ' vs ' + pred);
    }
    if (cls === 'constant') {
      seen.constant++;
      ok(vals.every(v => v === vals[0]) && form.coef.size === 0, 'class constant but varies: ' + text);
    } else seen.affine++;
  }
  ok(seen.constant > 80, 'only ' + seen.constant + ' constant expressions');
  ok(seen.affine > 250, 'only ' + seen.affine + ' affine expressions');
  ok(seen.other > 300, 'only ' + seen.other + ' non-affine expressions');
  ok(seen.checked > 600, 'checked ' + seen.checked);
});

test('P-class: the classifier is conservative, never calling a truly curved expression affine', () => {
  const r = rng(0xBEEF);
  let curved = 0;
  for (let i = 0; i < 3000; i++) {
    const text = expr(r, 1 + Math.floor(r() * 4));
    const m = build('vary x, y, z\n' + text + ' <= 0');
    if (m.err >= 0 || rank(m.classes.cons[0]) <= rank('affine')) continue;
    const f = p => m.cons[0].l(m.run(p));
    const vals = POINTS.map(f);
    if (vals.some(v => !Number.isFinite(v))) continue;
    const base = vals[0], a = [0, 1, 2].map(j => { const e = [0, 0, 0]; e[j] = 1; return f(e) - base; });
    const straight = POINTS.slice(1).every((p, k) => Math.abs(vals[k + 1] - (base + a[0] * p[0] + a[1] * p[1] + a[2] * p[2])) <= 1e-9 * (1 + Math.abs(vals[k + 1])));
    if (!straight) curved++;
  }
  ok(curved > 500, 'only ' + curved + ' curved expressions seen');
});
