import { KEYWORDS } from '../data/keywords.js';
import { $, esc } from './dom.js';

const IDLE = 'Click to insert at the cursor';
const LINE = 30;

function today() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export function keywordsHtml() {
  return KEYWORDS.map(([group, keys], g) => '<div class="kg" role="group" aria-label="' + group + '"><span class="kl" aria-hidden="true">' + group + '</span><div class="kk">' + keys.map((k, i) => '<button type="button" tabindex="-1" data-g="' + g + '" data-i="' + i + '" aria-description="' + esc(k[4] + ', for example ' + k[3]) + '">' + esc(k[0]) + '</button>').join('') + '</div></div>').join('');
}

function tabsHtml() {
  return KEYWORDS.map(([group], g) => '<button type="button" data-t="' + g + '">' + esc(group) + '</button>').join('');
}

function hintHtml(key) {
  return key ? '<code>' + esc(key[3]) + '</code> ' + esc(key[4]) : IDLE;
}

export function place(value, start, end, kind, template) {
  const text = template.replace('@today', today());
  const first = value.lastIndexOf('\n', start - 1) + 1;
  const stop = value.indexOf('\n', end);
  const last = stop < 0 ? value.length : stop;
  const line = value.slice(first, last);
  let from = start;
  let to = start;
  let body;
  if (kind === 'line') {
    from = line.trim() ? last : first;
    to = last;
    body = (line.trim() ? '\n' : '') + text;
  } else {
    const cut = line.search(/#|\/\//);
    const code = cut < 0 ? line : line.slice(0, cut);
    let lead = '';
    let picked = value.slice(start, end);
    let before = value.slice(first, start);
    if (kind === 'note') {
      from = to = last;
      body = (line.trim() ? ' ' : '') + text;
    } else {
      if (cut >= 0 && !code.trim()) {
        from = to = last;
        lead = '\n';
        before = picked = '';
      } else if (cut >= 0 && end > first + cut) {
        from = to = first + code.trimEnd().length;
        before = code.trimEnd();
        picked = '';
      } else if (kind === 'fn') to = end;
      else {
        from = to = end;
        before = value.slice(first, end);
      }
      const rest = lead ? '' : value.slice(to, last);
      if (kind === 'tight') body = text;
      else {
        const gap = kind === 'fn' ? /[\w)\]]$/.test(before) : /[^\s([,]$/.test(before);
        const subject = kind === 'rule' && !before.trim() ? '‹x› ' : '';
        const core = kind === 'fn' ? text + '(' + (picked || '‹›') + ')' : subject ? subject + text.replace(/[‹›]/g, '') : text;
        const tail = kind === 'op' ? !/^\s/.test(rest) : /^[^\s),\]]/.test(rest);
        body = (gap ? ' ' : '') + core + (tail ? ' ' : '');
      }
      body = lead + body;
    }
  }
  const a = body.indexOf('‹');
  const b = body.indexOf('›');
  const plain = body.replace(/[‹›]/g, '');
  return { from, to, text: plain, start: from + (a < 0 ? plain.length : a), end: from + (a < 0 ? plain.length : b - 1) };
}

export function initKeywords({ ed, changed }) {
  const box = $('keys');
  const hint = $('keyHint');
  box.innerHTML = keywordsHtml();
  const tabs = $('keyTabs');
  tabs.innerHTML = tabsHtml();
  const pick = g => {
    [...box.children].forEach((el, i) => el.classList.toggle('on', i === g));
    [...tabs.children].forEach((el, i) => el.setAttribute('aria-pressed', String(i === g)));
  };
  pick(0);
  tabs.addEventListener('mousedown', e => e.preventDefault());
  tabs.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    pick(+b.dataset.t);
    rest(box.children[b.dataset.t].querySelector('button'));
  });
  const buttons = [...box.querySelectorAll('button')];
  const keyOf = b => KEYWORDS[b.dataset.g][1][b.dataset.i];
  let current = buttons[0];
  if (current) current.tabIndex = 0;
  const show = key => { hint.innerHTML = hintHtml(key); };
  const rest = b => {
    current.tabIndex = -1;
    current = b;
    b.tabIndex = 0;
  };
  show(null);
  box.addEventListener('pointerdown', e => e.pointerType === 'mouse' && e.target.closest('button') && e.preventDefault());
  box.addEventListener('mousedown', e => e.target.closest('button') && e.preventDefault());
  box.addEventListener('pointerover', e => {
    const b = e.target.closest('button');
    show(b ? keyOf(b) : null);
  });
  box.addEventListener('pointerleave', () => show(null));
  box.addEventListener('focusin', e => {
    const b = e.target.closest('button');
    if (!b) return;
    rest(b);
    show(keyOf(b));
  });
  box.addEventListener('focusout', () => show(null));
  box.addEventListener('keydown', e => {
    const at = buttons.indexOf(e.target);
    if (at < 0) return;
    const group = e.target.closest('.kg');
    const side = { ArrowDown: 'nextElementSibling', ArrowUp: 'previousElementSibling' }[e.key];
    const to = side ? group[side]?.querySelector('button') : buttons[{ ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 }[e.key]];
    if (e.key === 'Escape') ed.focus();
    if (!to) return;
    e.preventDefault();
    pick(+to.dataset.g);
    to.focus();
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const key = keyOf(b);
    const p = place(ed.value, ed.selectionStart, ed.selectionEnd, key[1], key[2]);
    ed.focus({ preventScroll: true });
    ed.setRangeText(p.text, p.from, p.to, 'end');
    ed.setSelectionRange(p.start, p.end);
    changed();
    show(key);
    const pane = ed.closest('.sheet');
    const top = (ed.value.slice(0, p.start).split('\n').length - 1) * LINE;
    if (top < pane.scrollTop) pane.scrollTop = top;
    else if (top + LINE > pane.scrollTop + pane.clientHeight) pane.scrollTop = top + LINE - pane.clientHeight;
  });
}
