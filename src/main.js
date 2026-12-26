import { build, solve, toJSON, fromJSON, version, examples as EX, spec as SPEC } from './engine/index.js';
import { handle } from './engine/protocol.js';
import { $, store, esc, toast, copy } from './ui/dom.js';
import { tint, play, rest } from './ui/icon.js';
import { ed, highlightHtml, numbersHtml, chipsHtml, caret } from './ui/editor.js';
import { row, rowsHtml } from './ui/rows.js';
import { verdict, fixHtml } from './ui/verdict.js';
import { menu } from './ui/menus.js';
import { createSolverClient, makeWorker, FALLBACK_NOTE, FALLBACK_TEXT } from './ui/solver-client.js';
import { initSpec } from './ui/spec-dialog.js';
import { initPhase7 } from './ui/phase7.js';

let M, RM, SOL, LV, PLOT, RT, pending, sheet, timer, p7, rowsH = [], pv = 0, notes = [];

const workText = work => Math.round(work / 1e6) + ' million work units';

function banner(text, extra) {
  $('notice').hidden = false;
  if (extra) $('notice').innerHTML = esc(text) + extra;
  else $('notice').textContent = text;
}

function paint() {
  rowsH = RM.out.map((R, i) => row(LV[i], i, RM));
  $('res').innerHTML = rowsHtml(rowsH);
  $('res').classList.remove('stale'); $('notice').hidden = true; $('verdict').classList.remove('stale'); play();
  verdict(RM, SOL, pv, PLOT);
  p7.updated(RM, SOL);
}

const client = createSolverClient({
  makeWorker,
  fallback: (msg, reply) => handle(msg, reply),
  onResult: ({ result, lines, plot }) => {
    if (pending !== M) return;
    RM = pending;
    RT = sheet;
    SOL = notes.length ? { ...result, notes: [...result.notes, ...notes] } : result;
    LV = lines;
    PLOT = plot;
    paint();
    if (plot && plot.var !== Math.min(pv, (RM.vis ?? RM.unk.length) - 1)) client.plot(pv);
  },
  onPlot: ({ plot }) => {
    PLOT = plot;
    verdict(RM, SOL, pv, PLOT);
  },
  onSlow: () => banner('Still solving…'),
  onProgress: ({ work }) => banner('Still solving… ' + workText(work)),
  onError: ({ message }) => banner(message + (SOL ? ' Last good answer shown.' : '')),
  onNote: code => { if (code === FALLBACK_NOTE) notes.push({ code, text: FALLBACK_TEXT }); }
});

function run() {
  if (M.err >= 0) {
    client.cancel();
    rowsH = M.out.map((R, i) => R.k === 'err' ? '<span class="e">' + esc(R.err) + '</span>' : rowsH[i] || '');
    $('res').innerHTML = rowsHtml(rowsH);
    const bad = M.diagnostics.find(d => d.severity === 'error' && d.line === M.err);
    banner('Line ' + (M.err + 1) + ': ' + M.out[M.err].err + '.' + (SOL ? ' Last good answer shown.' : ''), bad ? fixHtml(bad, M) : '');
    $('verdict').classList.add('stale'); p7.updated(M, SOL); return;
  }
  rest();
  pending = M;
  client.solve(sheet, pv);
}

function update(now) {
  const at = performance.now(), text = ed.value; store.set('pc.sheet', text); p7.changed(text);
  M = build(text); sheet = text;
  $('hl').innerHTML = highlightHtml(M);
  $('nums').innerHTML = numbersHtml(M);
  $('res').classList.add('stale'); caret();
  clearTimeout(timer);
  now ? run() : timer = setTimeout(run, Math.max(0, 150 - (performance.now() - at)));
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
$('vbody').addEventListener('click', e => { const b = e.target.closest('.arow'); if (b && (RM.vis ?? RM.unk.length) > 1) { pv = +b.dataset.v; if (!client.plot(pv)) verdict(RM, SOL, pv, PLOT); } });
$('copyBtn').addEventListener('click', () => {
  if (!SOL || M.err >= 0 || SOL.status === 'free') return toast('Nothing to copy');
  const t = RM.unk.slice(0, RM.vis ?? RM.unk.length).map((s, i) => RM.names[s] + ' = ' + +SOL.x[i].toPrecision(10)).concat(RM.obj ? [RM.obj.label + ' = ' + +SOL.f.toPrecision(10)] : []).join('\n');
  t ? copy(t, 'answer') : toast('Nothing to copy');
});
['theme', 'skin'].forEach(k => setLook(k, document.documentElement.dataset[k]));
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', tint);
p7 = initPhase7({ ed, seed: EX[0].t, get: () => (M.err >= 0 || !RM ? { M, SOL: null, text: ed.value } : { M: RM, SOL, text: RT }), setText: load, toast, copy });
client.start();
load(p7.start());
initSpec(SPEC);
window.PerfectCell = { build, solve, toJSON, fromJSON, version, examples: EX, spec: SPEC };
if (globalThis.location && new URLSearchParams(location.search).has('selftest')) import('./ui/selftest.js').then(m => m.selftest({ build, solve })).catch(() => toast('The self-test runs from index.html'));
