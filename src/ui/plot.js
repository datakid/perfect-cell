import { esc } from './dom.js';
import { fmt } from './format.js';

const W = 340;
const H = 150;

let drawn = null;

export function lastPlot() {
  return drawn;
}

export function plotHtml(P, M) {
  if (!P) return '';
  drawn = P;
  const points = P.points, steps = points.length - 1, [a, b] = P.domain, x0 = P.x0, ys = P.y0;
  const finite = points.filter(p => isFinite(p.y));
  let low = Math.min(...finite.map(p => p.y)), high = Math.max(...finite.map(p => p.y));
  if (high - low < 1e-12) {
    low -= 1;
    high += 1;
  }
  const X = v => (8 + (v - a) / (b - a) * (W - 16)).toFixed(1), Y = v => (H - 24 - (v - low) / (high - low) * (H - 42)).toFixed(1);
  let dOk = '', dNo = '', ar = '', on = false;
  const base = H - 20;
  points.forEach((p, i) => {
    const k = isFinite(p.y) && p.ok;
    if (k) ar += (on ? 'L' : 'M' + X(p.x) + ' ' + base + 'L') + X(p.x) + ' ' + Y(p.y);
    else if (on) ar += 'L' + X(points[i - 1].x) + ' ' + base + 'Z';
    on = k;
  });
  if (on) ar += 'L' + X(b) + ' ' + base + 'Z';
  for (let i = 1; i <= steps; i++) {
    const p = points[i - 1], q = points[i];
    if (!isFinite(p.y) || !isFinite(q.y)) continue;
    const s = 'M' + X(p.x) + ' ' + Y(p.y) + 'L' + X(q.x) + ' ' + Y(q.y);
    if (p.ok && q.ok) dOk += s;
    else dNo += s;
  }
  const name = esc(P.name), what = esc(P.what);
  return '<div class="plot"><span class="cap">' + what + ' as ' + name + ' moves</span><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Curve of ' + what + ' against ' + name + '">' +
    (!M.obj && low <= 0 && high >= 0 ? '<line class="pz" x1="8" x2="' + (W - 8) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>' : '') +
    '<defs><linearGradient id="pg" x2="0" y2="1"><stop class="g0"/><stop class="g1" offset="1"/></linearGradient></defs><line class="pz" x1="8" x2="' + (W - 8) + '" y1="' + base + '" y2="' + base + '"/><path fill="url(#pg)" d="' + ar + '"/><path class="pb" d="' + dNo + '"/><path class="pa" d="' + dOk + '"/>' +
    (isFinite(ys) ? '<line class="pm" x1="' + X(x0) + '" x2="' + X(x0) + '" y1="' + Y(ys) + '" y2="' + (H - 20) + '"/>' : '') +
    P.alts.map(q => '<circle class="pe" cx="' + X(q.x) + '" cy="' + Y(q.y) + '" r="4"/>').join('') +
    (isFinite(ys) ? '<circle class="ph" cx="' + X(x0) + '" cy="' + Y(ys) + '" r="10"/><circle class="pd" cx="' + X(x0) + '" cy="' + Y(ys) + '" r="5"/>' : '') +
    '<text x="8" y="' + (H - 6) + '">' + fmt(a) + '</text><text x="' + (W - 8) + '" y="' + (H - 6) + '" text-anchor="end">' + fmt(b) + '</text><text x="' + X(x0) + '" y="' + (H - 6) + '" text-anchor="middle" style="fill:var(--acc);font-weight:700">' + fmt(x0) + '</text></svg>' +
    (dNo ? '<div class="stat">dashed = breaks a rule</div>' : '') + '</div>';
}
