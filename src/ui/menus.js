import { EX } from '../data/examples.js';
import { $, store } from './dom.js';

export function menu(open) { $('exMenu').classList.toggle('open', open); $('exBtn').setAttribute('aria-expanded', open); if (open) $('exMenu').innerHTML = menuHtml(); else if ($('exMenu').contains(document.activeElement)) $('exBtn').focus(); }

function menuHtml() {
  return EX.map((e, i) => '<button role="menuitem" data-i="' + i + '"><b>' + e.n + '</b><span>' + e.d + '</span></button>').join('') + (store.get('pc.prev') ? '<button role="menuitem" class="sep" data-i="prev"><b>Previous sheet</b><span>As it was before the last example</span></button>' : '');
}
