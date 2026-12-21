import { $ } from './dom.js';

const ico = $('ico'), tc = $('tc'), cv = document.createElement('canvas'), cx = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion:reduce)');
const TILE = new Path2D('M14 0h36a14 14 0 0 1 14 14v36a14 14 0 0 1-14 14H14A14 14 0 0 1 0 50V14A14 14 0 0 1 14 0z'), MARK = new Path2D('M48 37V22a4 4 0 0 0-4-4H22a4 4 0 0 0-4 4v20a4 4 0 0 0 4 4h15');
cv.width = cv.height = 64;
let raf = 0;

function icon(t) {
  const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim(), dark = cs.colorScheme === 'dark';
  const u = Math.min(1, t / .7), d = u < .5 ? 4 * u * u * u : 1 - Math.pow(2 - 2 * u, 3) / 2, q = Math.max(0, (t - .55) / .45) - 1, s = t < 1 ? Math.max(0, 1 + 2.70158 * q * q * q + 1.70158 * q * q) : 1;
  cx.clearRect(0, 0, 64, 64);
  cx.fillStyle = v(dark ? '--card' : '--acc'); cx.fill(TILE);
  cx.strokeStyle = cx.fillStyle = v(dark ? '--acc' : '--card'); cx.lineWidth = 5;
  if (d < 1) { cx.globalAlpha = .28; cx.setLineDash([]); cx.stroke(MARK); cx.globalAlpha = 1; cx.setLineDash([91, 91]); cx.lineDashOffset = 91 * (1 - d); }
  else cx.setLineDash([]);
  if (d > 0) cx.stroke(MARK);
  cx.fillRect(46 - 5 * s, 46 - 5 * s, 10 * s, 10 * s);
  try { ico.href = cv.toDataURL(); } catch (e) {}
}
export function tint() { tc.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); raf || icon(1); }
export function rest() { $('logo').classList.remove('run'); $('vbody').classList.remove('tick'); if (!raf) return; cancelAnimationFrame(raf); raf = 0; icon(1); }
export function play() {
  const g = $('logo');
  g.classList.remove('run'); void g.getBoundingClientRect(); g.classList.add('run');
  cancelAnimationFrame(raf); raf = 0;
  if (calm.matches) return icon(1);
  const t0 = performance.now(); let last = 0;
  const step = now => { const t = Math.min(1, Math.max(0, now - t0) / 800); if (t === 1 || now - last > 32) { icon(t); last = now; } raf = t < 1 ? requestAnimationFrame(step) : 0; };
  raf = requestAnimationFrame(step);
}
