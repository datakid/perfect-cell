import { FN } from '../engine/constants.js';
import { CHIPS } from '../data/examples.js';
import { $, esc } from './dom.js';
import { markHtml } from './format.js';

const KW = /^(maximi[sz]e|minimi[sz]e|max|min|by|changing|varying|adjusting|between|and|is|are|at|least|most|integers?|whole|find|vary|change|adjust|solve|for|make|as|possible|large|small|no|more|less|than|not|up|to|what|unknowns?|equals?|plus|minus|times|divided|multiplied|squared|cubed|percent|of|above|below|under|greater|numbers?|big|high|low|little|tolerance)$/i;
export const ed = $('ed');
export const LH = 30;

function paint(line, M) {
  const ci = line.search(/#|\/\//), code = ci < 0 ? line : line.slice(0, ci), com = ci < 0 ? '' : line.slice(ci);
  return code.replace(/([A-Za-z_]\w*)|((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([<>=≤≥?]+)|&/gi, (m, id, num, op, off, str) => {
    if (id) { const low = id.toLowerCase(), s = M.idx.get(low); if (FN[low] && /^\s*\(/.test(str.slice(off + m.length))) return '<span class="f">' + m + '</span>'; if (s !== undefined) return M.uset.has(s) ? '<span class="u">' + m + '</span>' : m; return KW.test(low) ? '<span class="k">' + m + '</span>' : m; }
    if (op) return '<span class="op">' + esc(m) + '</span>';
    return esc(m);
  }) + (com ? '<span class="c">' + esc(com) + '</span>' : '');
}

export function caret() { const n = ed.value.slice(0, ed.selectionStart).split('\n').length - 1, k = $('nums').children; $('cur').style.transform = 'translateY(' + n * LH + 'px)'; for (let i = 0; i < k.length; i++) k[i].classList.toggle('on', i === n); }

function marksFor(M, i) {
  return M.diagnostics
    .filter(d => d.line === i && d.severity !== 'error' && d.to > d.from)
    .sort((a, b) => (a.severity === 'warning' ? 0 : 1) - (b.severity === 'warning' ? 0 : 1))
    .map(d => ({ from: d.from, to: d.to, cls: d.severity === 'warning' ? 'wy' : 'dt' }));
}

export function highlightHtml(M) {
  return M.lines.map((l, i) => '<div class="l">' + markHtml(paint(l, M), marksFor(M, i)) + '</div>').join('');
}

export function numbersHtml(M) {
  const warned = new Set(M.diagnostics.filter(d => d.severity === 'warning').map(d => d.line));
  return M.lines.map((_, i) => '<div' + (M.out[i].k === 'err' ? ' class="er"' : warned.has(i) ? ' class="wn"' : '') + '>' + (i + 1) + '</div>').join('');
}

export function chipsHtml() {
  return CHIPS.map(c => '<button data-s="' + c[1] + '">' + c[0] + '</button>').join('');
}
