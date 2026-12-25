import { createSheets } from './sheets.js';
import { sheetLink, readSheetLink } from './share.js';
import { exportCSV, resultRows, printDocument, printView, downloadFile } from './export.js';
import { attachLineAnnouncements, attachResultKeys, createVerdictAnnouncer, plotDescription, verdictSummary } from './a11y.js';
import { lastPlot } from './plot.js';
import { fmt as shortly } from './format.js';
import { lineViews } from '../engine/view.js';
import { toJSON } from '../engine/result.js';
import { esc } from './dom.js';
import { ask } from './ask.js';

const SAVE_DELAY = 500;
const fmt = v => String(+Number(v).toPrecision(10));
const $ = id => document.getElementById(id);

function memoryStorage() {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => void map.set(k, String(v)) };
}

function pickStorage() {
  try {
    const s = window.localStorage;
    s.getItem('pc.sheets');
    return s;
  } catch {
    return memoryStorage();
  }
}

function linesFor(M, SOL) {
  if (M.err >= 0 || !SOL) return M.out.map(R => (R.k === 'err' ? { k: 'err', diag: { message: R.err } } : { k: R.k }));
  return lineViews(M, SOL).map((v, i) => (v.k === 'err' ? { ...v, diag: { message: M.out[i].err } } : v));
}

function fileName(name, ext) {
  const base = String(name).replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '');
  return (base || 'sheet') + '.' + ext;
}

function dropdown(button, menu, menuHtml, onPick) {
  const items = () => [...menu.querySelectorAll('button')];
  const set = open => {
    menu.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    if (open) menu.innerHTML = menuHtml();
    else if (menu.contains(document.activeElement)) button.focus();
  };
  const close = () => {
    if (menu.classList.contains('open')) set(false);
  };
  button.addEventListener('click', e => {
    e.stopPropagation();
    const next = !menu.classList.contains('open');
    document.dispatchEvent(new CustomEvent('pc-close-menus'));
    set(next);
  });
  menu.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    set(false);
    onPick(b);
  });
  button.parentNode.addEventListener('keydown', e => {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    if (!menu.classList.contains('open')) set(true);
    const b = items();
    const i = b.indexOf(document.activeElement);
    if (b.length) b[i < 0 ? (d > 0 ? 0 : b.length - 1) : (i + d + b.length) % b.length].focus();
  });
  document.addEventListener('click', close);
  document.addEventListener('keydown', e => e.key === 'Escape' && close());
  document.addEventListener('pc-close-menus', close);
  return { close };
}

export function initPhase7({ ed, seed, get, setText, toast, copy }) {
  const storage = pickStorage();
  const fresh = storage.getItem('pc.sheets') == null && storage.getItem('pc.sheet') == null;
  const sheets = createSheets(storage);
  if (fresh) sheets.edit(seed);

  let pending = null;
  let failing = false;

  const report = r => {
    if (r && r.ok === false) {
      if (!failing) {
        failing = true;
        toast({ TOO_LONG: 'Sheet too long to save', TOO_LARGE: 'Sheets too large to save', STORAGE: 'Could not save in this browser' }[r.error] || 'Could not save');
      }
    } else failing = false;
    return r;
  };

  const flush = () => {
    if (pending === null) return;
    clearTimeout(pending.timer);
    const text = pending.text;
    pending = null;
    report(sheets.edit(text));
  };

  const changed = text => {
    if (pending === null && text === sheets.active.text) return;
    if (pending !== null) clearTimeout(pending.timer);
    pending = { text, timer: setTimeout(flush, SAVE_DELAY) };
  };

  const step = fn => {
    flush();
    const before = sheets.active.text;
    const text = fn();
    if (text !== before) setText(text);
  };

  const live = $('live');
  const vlive = $('vlive');
  const lineAnnouncer = attachLineAnnouncements({
    editor: ed,
    region: live,
    resultForLine: i => {
      const el = $('res').children[i];
      if ($('res').classList.contains('stale') && !(el && el.querySelector('.e'))) return null;
      const tags = el ? [...el.querySelectorAll('[data-tag]')].map(n => n.dataset.tag) : [];
      const t = el ? [el.textContent.replace(/\s+/g, ' ').trim(), ...tags].filter(Boolean).join(', ') : '';
      return t || null;
    }
  });
  const verdictAnnouncer = createVerdictAnnouncer({ region: vlive });
  attachResultKeys($('res'));
  $('verdict').setAttribute('aria-live', 'off');

  const mark = () => {
    const { M } = get();
    if (!M || M.err >= 0 || (M.vis ?? M.unk.length) < 2) return;
    for (const el of $('vbody').querySelectorAll('.arow')) {
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
    }
  };

  let restore = null;
  let restoreTimer = null;
  const refocus = () => {
    if (restore === null) return;
    const next = $('vbody').querySelector('.arow[data-v="' + restore + '"]');
    if (next && document.activeElement !== next) next.focus();
  };

  const told = document.createElement('p');
  told.className = 'sr';
  told.id = 'plottext';
  $('verdict').append(told);
  const describe = () => {
    const plot = $('vbody').querySelector('.plot svg') && lastPlot();
    const text = plot ? plotDescription(plot, { format: shortly }) : '';
    if (told.textContent !== text) told.textContent = text;
  };

  new MutationObserver(() => {
    describe();
    mark();
    refocus();
  }).observe($('vbody'), { childList: true, subtree: true });

  document.addEventListener('focusin', e => {
    if (!$('vbody').contains(e.target)) restore = null;
  });

  $('vbody').addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest('.arow');
    if (!el) return;
    e.preventDefault();
    restore = el.dataset.v;
    clearTimeout(restoreTimer);
    restoreTimer = setTimeout(() => {
      restore = null;
    }, 1500);
    el.click();
    mark();
    refocus();
  });
  $('vbody').addEventListener('click', mark);

  ed.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) {
      e.preventDefault();
      step(() => sheets.undo());
    } else if ((k === 'z' && e.shiftKey) || k === 'y') {
      e.preventDefault();
      step(() => sheets.redo());
    }
  });
  ed.addEventListener('beforeinput', e => {
    if (e.inputType === 'historyUndo') {
      e.preventDefault();
      step(() => sheets.undo());
    } else if (e.inputType === 'historyRedo') {
      e.preventDefault();
      step(() => sheets.redo());
    }
  });

  const sheetsMenuHtml = () => {
    const rows = sheets.list().map(s => '<button role="menuitem" data-id="' + esc(s.id) + '"' + (s.active ? ' aria-current="true"' : '') + '><b>' + esc(s.name) + '</b><span>' + (s.active ? 'open now · ' : '') + s.length + ' characters</span></button>').join('');
    return rows + '<button role="menuitem" class="act sep" data-a="new"><b>New sheet</b><span>Start from an empty sheet</span></button><button role="menuitem" class="act" data-a="rename"><b>Rename</b><span>This sheet</span></button><button role="menuitem" class="act" data-a="duplicate"><b>Duplicate</b><span>Keep a copy of this sheet</span></button><button role="menuitem" class="act" data-a="delete"><b>Delete</b><span>This sheet</span></button>';
  };

  const sheetsAction = async b => {
    flush();
    const a = b.dataset.a;
    const now = sheets.active;
    if (!a) {
      const text = sheets.select(b.dataset.id);
      if (text != null) {
        setText(text);
        toast('Opened ' + sheets.active.name);
      }
    } else if (a === 'new') {
      const r = sheets.create();
      if (r.error === 'LIMIT_SHEETS') toast('Up to 50 sheets');
      else {
        report(r);
        setText('');
        toast('New sheet');
      }
    } else if (a === 'rename') {
      const name = await ask({ title: 'Rename sheet', value: now.name, action: 'Rename' });
      if (name != null) report(sheets.rename(now.id, name));
    } else if (a === 'duplicate') {
      const r = sheets.duplicate(now.id);
      if (r.error === 'LIMIT_SHEETS') toast('Up to 50 sheets');
      else {
        report(r);
        setText(sheets.active.text);
        toast('Duplicated as ' + sheets.active.name);
      }
    } else if (a === 'delete') {
      if (await ask({ title: 'Delete sheet', text: now.name, action: 'Delete', danger: true })) {
        report(sheets.remove(now.id));
        setText(sheets.active.text);
        toast('Deleted');
      }
    }
  };

  dropdown($('shBtn'), $('shMenu'), sheetsMenuHtml, sheetsAction);

  const exportMenuHtml = () => '<button role="menuitem" data-a="csv"><b>CSV</b><span>One row per line with its value</span></button><button role="menuitem" data-a="json"><b>JSON</b><span>The whole result, exact values included</span></button><button role="menuitem" data-a="print"><b>Print</b><span>Sheet and verdict on paper</span></button>';

  const summaryOf = (M, SOL) => (M.err >= 0 || !SOL ? null : verdictSummary(SOL, { names: M.unk.slice(0, M.vis ?? M.unk.length).map(s => M.names[s]), goal: M.obj ? M.obj.label : null, format: fmt }));

  const exportAction = b => {
    flush();
    const { M, SOL, text } = get();
    const name = sheets.active.name;
    if (b.dataset.a === 'csv') {
      downloadFile(document, { name: fileName(name, 'csv'), type: 'text/csv;charset=utf-8', text: '\ufeff' + exportCSV(resultRows(text, linesFor(M, SOL))) });
    } else if (b.dataset.a === 'json') {
      if (M.err >= 0 || !SOL) return toast('Nothing to export');
      downloadFile(document, { name: fileName(name, 'json'), type: 'application/json', text: toJSON(SOL, text) });
    } else if (b.dataset.a === 'print') {
      const frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
      frame.addEventListener('load', () => {
        frame.contentWindow.focus();
        frame.contentWindow.print();
        setTimeout(() => frame.remove(), 1000);
      });
      frame.srcdoc = printDocument({ title: name, sheet: text, lines: linesFor(M, SOL), summary: summaryOf(M, SOL), format: fmt });
      document.body.append(frame);
    }
    if (text !== ed.value) toast('Still solving: this holds the last solved sheet');
  };

  dropdown($('exportBtn'), $('exportMenu'), exportMenuHtml, exportAction);

  $('shareBtn').addEventListener('click', () => {
    flush();
    const url = new URL(window.location.href);
    url.hash = '';
    const link = sheetLink(url.href, ed.value);
    if (link === null) toast('Sheet too long for a link');
    else copy(link, 'link');
  });

  const openFromHash = () => {
    const shared = readSheetLink(window.location.hash);
    if (shared === null) return false;
    flush();
    const opened = sheets.openShared(shared);
    if (opened.error === 'LIMIT_SHEETS') {
      toast('Up to 50 sheets. Delete one, then open the link again');
      return false;
    }
    report(opened);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    return true;
  };

  window.addEventListener('hashchange', () => {
    if (openFromHash()) {
      setText(sheets.active.text);
      toast('Opened shared sheet');
    }
  });
  const worker = document.querySelector('meta[name="pc-sw"]');
  if (worker && 'serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
    const register = () => navigator.serviceWorker.register(worker.content).catch(() => {});
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
  }
  let paper = null;
  window.addEventListener('beforeprint', () => {
    const { M, SOL } = get();
    const text = ed.value;
    const solved = get().text === text;
    paper?.remove();
    paper = printView(document, printDocument({ title: sheets.active.name, sheet: text, lines: solved ? linesFor(M, SOL) : [], summary: solved ? summaryOf(M, SOL) : null, format: fmt }));
  });
  window.addEventListener('afterprint', () => {
    paper?.remove();
    paper = null;
  });
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());

  return {
    start() {
      const shared = openFromHash();
      if (shared) toast('Opened shared sheet');
      return sheets.active.text;
    },
    changed,
    updated(M, SOL) {
      mark();
      lineAnnouncer.refresh();
      if (M.err >= 0) verdictAnnouncer.update($('notice').textContent);
      else if (SOL) verdictAnnouncer.update(summaryOf(M, SOL).text);
    },
    flush,
    sheets
  };
}
