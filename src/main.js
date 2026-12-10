import { build, solve, toJSON, fromJSON, version, examples as EX, spec as SPEC } from './engine/index.js';
import { $, store, esc, toast, copy } from './ui/dom.js';
import { tint, play } from './ui/icon.js';
import { ed, highlightHtml, numbersHtml, chipsHtml, caret } from './ui/editor.js';
import { row, rowsHtml } from './ui/rows.js';
import { verdict } from './ui/verdict.js';
import { menu } from './ui/menus.js';
import { initSpec } from './ui/spec-dialog.js';
import { initPhase7 } from './ui/phase7.js';

let M, SOL, timer, p7, rowsH = [], pv = 0;

function run() {
  if (M.err >= 0) {
    rowsH = M.out.map((R, i) => R.k === 'err' ? '<span class="e">' + esc(R.err) + '</span>' : rowsH[i] || '');
    $('res').innerHTML = rowsHtml(rowsH);
    $('notice').hidden = false; $('notice').textContent = 'Line ' + (M.err + 1) + ': ' + M.out[M.err].err + '.' + (SOL ? ' Last good answer shown.' : '');
    $('verdict').classList.add('stale'); p7.updated(M, SOL); return;
  }
  SOL = solve(M);
  const good = ['solved', 'optimal', 'calc'].includes(SOL.status);
  rowsH = M.out.map((R, i) => row(R, i, good, M, SOL));
  $('res').innerHTML = rowsHtml(rowsH);
  $('res').classList.remove('stale'); $('notice').hidden = true; $('verdict').classList.remove('stale'); play();
  verdict(M, SOL, pv);
  p7.updated(M, SOL);
}

function update(now) {
  const text = ed.value; store.set('pc.sheet', text); p7.changed(text);
  M = build(text);
  $('hl').innerHTML = highlightHtml(M);
  $('nums').innerHTML = numbersHtml(M);
  $('res').classList.add('stale'); caret();
  clearTimeout(timer);
  now ? run() : timer = setTimeout(run, 150);
}
function load(text) { ed.value = text; ed.setSelectionRange(text.length, text.length); pv = 0; update(true); }
function setLook(k, v) { const r = document.documentElement; r.classList.add('sw'); r.dataset[k] = v; tint(); [...$(k).children].forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); }); void r.offsetWidth; r.classList.remove('sw'); store.set('pc.' + k, v); }

$('chips').innerHTML = chipsHtml();
$('chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ed.focus(); ed.setRangeText(b.dataset.s, ed.selectionStart, ed.selectionEnd, 'end'); update(); });
ed.addEventListener('input', () => update());
['keyup', 'click', 'focus', 'select'].forEach(v => ed.addEventListener(v, caret));
document.addEventListener('selectionchange', () => document.activeElement === ed && caret());
['theme', 'skin'].forEach(k => $(k).addEventListener('click', e => e.target.dataset.v && setLook(k, e.target.dataset.v)));
$('exBtn').addEventListener('click', e => { e.stopPropagation(); menu(!$('exMenu').classList.contains('open')); });
$('exMenu').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const cur = ed.value, t = b.dataset.i === 'prev' ? store.get('pc.prev') : EX[b.dataset.i].t; if (cur.trim() && cur !== t && !EX.some(x => x.t === cur)) store.set('pc.prev', cur); menu(false); load(t); ed.focus(); });
document.addEventListener('click', () => menu(false));
document.addEventListener('keydown', e => e.key === 'Escape' && menu(false));
$('exBtn').parentNode.addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); if (!$('exMenu').classList.contains('open')) menu(true); const b = [...$('exMenu').children], i = b.indexOf(document.activeElement); b[i < 0 ? (d > 0 ? 0 : b.length - 1) : (i + d + b.length) % b.length].focus(); });
$('res').addEventListener('click', e => { const s = e.target.closest('[data-c]'); if (s) copy(String(+(+s.dataset.c).toPrecision(12)), s.textContent.replace(/^[→≈▲▼]\s*/, '')); });
$('vbody').addEventListener('click', e => { const b = e.target.closest('.arow'); if (b && M.unk.length > 1) { pv = +b.dataset.v; verdict(M, SOL, pv); } });
$('copyBtn').addEventListener('click', () => {
  if (!SOL || M.err >= 0 || SOL.status === 'free') return toast('Nothing to copy');
  const t = M.unk.map((s, i) => M.names[s] + ' = ' + +SOL.x[i].toPrecision(10)).concat(M.obj ? [M.obj.label + ' = ' + +SOL.f.toPrecision(10)] : []).join('\n');
  t ? copy(t, 'answer') : toast('Nothing to copy');
});
['theme', 'skin'].forEach(k => setLook(k, document.documentElement.dataset[k]));
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', tint);
p7 = initPhase7({ ed, seed: EX[0].t, get: () => ({ M, SOL }), setText: load, toast, copy });
load(p7.start());
initSpec(SPEC);
window.PerfectCell = { build, solve, toJSON, fromJSON, version, examples: EX, spec: SPEC };
