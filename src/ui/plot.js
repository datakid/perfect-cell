import { esc } from './dom.js';
import { fmt } from './format.js';

export function plot(M, SOL, pv) {
  const S = SOL, n = M.unk.length;
  if (!n || !['solved', 'optimal', 'infeasible'].includes(S.status)) return '';
  const vi = Math.min(pv, n - 1), x0 = S.x[vi], xs = [x0, ...S.alts.map(a => a.x[vi])], lo = Math.min(...xs), hi = Math.max(...xs), pad = Math.max((hi - lo) * .6, Math.abs(x0) * .9, 1), a = lo - pad, b = hi + pad, N = 96, P = [];
  const eq = M.cons.filter(c => c.op === '=');
  const val = E => M.obj ? M.obj.f(E) : eq.length === 1 ? eq[0].l(E) - eq[0].r(E) : Math.hypot(...M.cons.map(c => { const d = (c.l(E) - c.r(E)) * c.s; return c.op === '=' ? d : Math.max(0, c.op === '<' ? d : -d); }));
  for (let i = 0; i <= N; i++) { const z = S.x.slice(); z[vi] = a + (b - a) * i / N; const E = M.run(z); P.push({ x: z[vi], y: val(E), ok: !M.obj || M.cons.every(c => M.holds(c, E)) }); }
  const F = P.filter(p => isFinite(p.y)); if (F.length < 2) return '';
  let y0 = Math.min(...F.map(p => p.y)), y1 = Math.max(...F.map(p => p.y)); if (y1 - y0 < 1e-12) { y0 -= 1; y1 += 1; }
  const W = 340, H = 150, X = v => (8 + (v - a) / (b - a) * (W - 16)).toFixed(1), Y = v => (H - 24 - (v - y0) / (y1 - y0) * (H - 42)).toFixed(1);
  let dOk = '', dNo = '', ar = '', on = false; const base = H - 20;
  P.forEach((p, i) => { const k = isFinite(p.y) && p.ok; if (k) ar += (on ? 'L' : 'M' + X(p.x) + ' ' + base + 'L') + X(p.x) + ' ' + Y(p.y); else if (on) ar += 'L' + X(P[i - 1].x) + ' ' + base + 'Z'; on = k; });
  if (on) ar += 'L' + X(b) + ' ' + base + 'Z';
  for (let i = 1; i <= N; i++) { const p = P[i - 1], q = P[i]; if (!isFinite(p.y) || !isFinite(q.y)) continue; const s = 'M' + X(p.x) + ' ' + Y(p.y) + 'L' + X(q.x) + ' ' + Y(q.y); p.ok && q.ok ? dOk += s : dNo += s; }
  const ys = val(S.E), name = esc(M.names[M.unk[vi]]), what = M.obj ? esc(M.obj.label) : eq.length === 1 ? 'left − right' : 'total miss';
  return '<div class="plot"><span class="cap">' + what + ' as ' + name + ' moves</span><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Curve of ' + what + ' against ' + name + '">' +
    (!M.obj && y0 <= 0 && y1 >= 0 ? '<line class="pz" x1="8" x2="' + (W - 8) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>' : '') +
    '<defs><linearGradient id="pg" x2="0" y2="1"><stop class="g0"/><stop class="g1" offset="1"/></linearGradient></defs><line class="pz" x1="8" x2="' + (W - 8) + '" y1="' + base + '" y2="' + base + '"/><path fill="url(#pg)" d="' + ar + '"/><path class="pb" d="' + dNo + '"/><path class="pa" d="' + dOk + '"/>' +
    (isFinite(ys) ? '<line class="pm" x1="' + X(x0) + '" x2="' + X(x0) + '" y1="' + Y(ys) + '" y2="' + (H - 20) + '"/>' : '') +
    S.alts.map(q => '<circle class="pe" cx="' + X(q.x[vi]) + '" cy="' + Y(val(M.run(q.x))) + '" r="4"/>').join('') +
    (isFinite(ys) ? '<circle class="ph" cx="' + X(x0) + '" cy="' + Y(ys) + '" r="10"/><circle class="pd" cx="' + X(x0) + '" cy="' + Y(ys) + '" r="5"/>' : '') +
    '<text x="8" y="' + (H - 6) + '">' + fmt(a) + '</text><text x="' + (W - 8) + '" y="' + (H - 6) + '" text-anchor="end">' + fmt(b) + '</text><text x="' + X(x0) + '" y="' + (H - 6) + '" text-anchor="middle" style="fill:var(--acc);font-weight:700">' + fmt(x0) + '</text></svg>' +
    (dNo && M.obj ? '<div class="stat">dashed = breaks a rule</div>' : '') + '</div>';
}
