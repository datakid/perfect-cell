import { esc } from './dom.js';
import { fmt } from './format.js';

function cell(R, i, good, M, SOL) {
  const E = SOL.E, val = (v, c) => '<span class="' + c + '" data-c="' + v + '">' + fmt(v) + '</span>';
  if (R.k === 'def') return val(E[R.slot], 'v');
  if (R.k === 'val') return val(R.f(E), 'v');
  if (R.k === 'decl') return '<span class="m" style="margin:0">' + R.tag + '</span>';
  if (R.k === 'obj') return M.obj && M.obj.line === i ? '<span class="o" data-c="' + SOL.f + '">' + (M.obj.sign < 0 ? '▲ ' : '▼ ') + fmt(SOL.f) + '</span>' : '<span class="m" style="margin:0">superseded</span>';
  if (R.k === 'unk') { const v = E[R.slot]; return SOL.status === 'free' || !M.uset.has(R.slot) && !good ? '<span class="v">?</span>' : '<span class="s" data-c="' + v + '">' + (good ? '→ ' : '≈ ') + fmt(v) + '</span>' + (R.was != null && Math.abs(R.was - v) > 1e-9 * (1 + Math.abs(v)) ? '<span class="m">was ' + fmt(R.was) + '</span>' : ''); }
  if (R.k === 'con') return R.cons.map(c => { const l = c.l(E), r = c.r(E), ok = M.holds(c, E), tight = ok && c.op !== '=' && Math.abs(l - r) * c.s < 1e-6 && M.unk.length; return '<span class="' + (ok ? 'ok' : 'bad') + '">' + (ok ? '✓ ' : '✗ ') + fmt(l) + ' ' + { '=': '=', '<': '≤', '>': '≥' }[c.op] + ' ' + fmt(r) + '</span>' + (tight ? '<span class="t">tight</span>' : ''); }).join(' ');
  return '';
}

export function row(R, i, good, M, SOL) {
  const text = M.diagnostics.filter(d => d.line === i && d.severity === 'warning').map(d => d.message).join('; ');
  return cell(R, i, good, M, SOL) + (text && R.k !== 'err' ? '<span class="wm" title="' + esc(text) + '"> · ' + esc(text) + '</span>' : '');
}

export function rowsHtml(rowsH) {
  return rowsH.map(h => '<div>' + h + '</div>').join('');
}
