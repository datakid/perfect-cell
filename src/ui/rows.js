import { esc } from './dom.js';
import { fmt, dayText } from './format.js';

const OPS = { '=': '=', '<': '≤', '>': '≥' };

const val = (v, c) => '<span class="' + c + '" data-c="' + v + '">' + fmt(v) + '</span>';


const quiet = text => '<span class="m" style="margin:0">' + text + '</span>';

function consHtml(cons) {
  return cons.map(c => '<span class="' + (c.ok ? 'ok' : 'bad') + '">' + (c.ok ? '✓ ' : '✗ ') + fmt(c.l) + ' ' + OPS[c.op] + ' ' + fmt(c.r) + '</span>' + (c.tight ? '<span class="t">tight</span>' : '')).join(' ');
}

function unknownHtml(view) {
  if (view.shown === 'unknown') return '<span class="v">?</span>';
  return '<span class="s" data-c="' + view.value + '">' + (view.shown === 'arrow' ? '→ ' : '≈ ') + fmt(view.value) + '</span>' + (view.was !== undefined ? '<span class="m">was ' + fmt(view.was) + '</span>' : '');
}

function cell(view) {
  switch (view.k) {
    case 'def':
      if (view.unit) return val(view.shown, 'v') + ' <span class="u">' + esc(view.unit) + '</span>';
      return view.date ? '<span class="v" data-c="' + view.value + '">' + dayText(view.value) + '</span>' : val(view.value, 'v');
    case 'val':
      return view.unit ? val(view.shown, 'v') + ' <span class="u">' + esc(view.unit) + '</span>' : val(view.value, 'v');
    case 'table':
      return quiet('table · ' + view.names.join(', ') + ' · ' + view.rows + (view.rows === 1 ? ' row' : ' rows'));
    case 'list':
      return '<span class="v">[' + view.items.slice(0, 8).map(fmt).join(', ') + (view.items.length > 8 ? ', … ' + view.items.length + ' values' : '') + ']</span>';
    case 'decl':
      return quiet(view.tag);
    case 'obj':
      return view.superseded ? quiet('superseded') : '<span class="o" data-c="' + view.value + '">' + (view.dir > 0 ? '▲ ' : '▼ ') + fmt(view.value) + '</span>';
    case 'unk':
      return unknownHtml(view);
    case 'con':
      return consHtml(view.cons);
    default:
      return '';
  }
}

export function row(view, i, M) {
  const text = M.diagnostics.filter(d => d.line === i && d.severity === 'warning').map(d => d.message).join('; ');
  return cell(view) + (view.mark ? '<span class="t ' + (view.mark === 'conflict' ? 'cx' : 'iv') + '" data-tag="' + (view.mark === 'conflict' ? 'conflict' : 'feeds it') + '"></span>' : '') + (text ? '<span class="wm" title="' + esc(text) + '"> · ' + esc(text) + '</span>' : '');
}

export function rowsHtml(rowsH) {
  return rowsH.map(h => '<div>' + h + '</div>').join('');
}
