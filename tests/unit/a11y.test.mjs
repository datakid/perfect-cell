import { test, eq, ok } from '../lib/t.mjs';
import { attachLineAnnouncements, copyValueButton, verdictSummary, createVerdictAnnouncer, makeActivatable, plotDescription } from '../../src/ui/a11y.js';

class Target {
  constructor() {
    this.map = new Map();
  }
  addEventListener(name, fn) {
    if (!this.map.has(name)) this.map.set(name, new Set());
    this.map.get(name).add(fn);
  }
  removeEventListener(name, fn) {
    if (this.map.has(name)) this.map.get(name).delete(fn);
  }
  fire(name) {
    for (const fn of [...(this.map.get(name) || [])]) fn();
  }
  listeners() {
    let n = 0;
    for (const set of this.map.values()) n += set.size;
    return n;
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function setup(results, options = {}) {
  const doc = new Target();
  doc.activeElement = null;
  const editor = new Target();
  editor.ownerDocument = doc;
  editor.value = 'a = 1\nb = a + 1\nmaximize b';
  editor.selectionStart = 0;
  const writes = [];
  const region = {
    value: '',
    get textContent() {
      return this.value;
    },
    set textContent(v) {
      this.value = v;
      writes.push(v);
    }
  };
  const handle = attachLineAnnouncements({ editor, region, resultForLine: line => results[line], delay: 5, ...options });
  return { doc, editor, region, writes, handle };
}

test('moving to a line announces that line once after the delay', async () => {
  const { doc, editor, region, writes } = setup(['1', '2', '3']);
  doc.activeElement = editor;
  editor.selectionStart = 6;
  editor.fire('keyup');
  eq(region.value, '');
  await sleep(30);
  eq(region.value, 'Line 2: 2');
  eq(writes.length, 1);
});

test('a burst of events produces a single announcement and a single lookup', async () => {
  let lookups = 0;
  const { doc, editor, writes } = setup({ 0: null }, {});
  const counted = new Proxy([], { get: (t, k) => (k === '0' ? String(++lookups) : undefined) });
  const second = setup(counted);
  second.doc.activeElement = second.editor;
  for (let i = 0; i < 20; i++) {
    second.editor.fire('input');
    second.editor.fire('keyup');
    second.doc.fire('selectionchange');
  }
  await sleep(30);
  eq(lookups, 1);
  eq(second.writes, ['Line 1: 1']);
  eq([doc.activeElement, editor.value.length > 0, writes.length], [null, true, 0]);
});

test('the same message is not announced twice in a row', async () => {
  const { doc, editor, writes } = setup(['1', '2', '3']);
  doc.activeElement = editor;
  editor.fire('focus');
  await sleep(30);
  editor.fire('click');
  await sleep(30);
  eq(writes, ['Line 1: 1']);
});

test('a changed result on the same line is announced again', async () => {
  const results = ['1'];
  const { doc, editor, handle, writes } = setup(results);
  doc.activeElement = editor;
  editor.fire('focus');
  await sleep(30);
  results[0] = '9';
  handle.refresh();
  await sleep(30);
  eq(writes, ['Line 1: 1', 'Line 1: 9']);
});

test('nothing is announced when the editor is not focused', async () => {
  const { editor, doc, writes } = setup(['1', '2', '3']);
  editor.fire('input');
  doc.fire('selectionchange');
  await sleep(30);
  eq(writes.length, 0);
});

test('selection changes only count while the editor has focus', async () => {
  const { editor, doc, writes } = setup(['1', '2', '3']);
  doc.fire('selectionchange');
  await sleep(30);
  eq(writes.length, 0);
  doc.activeElement = editor;
  editor.selectionStart = 17;
  doc.fire('selectionchange');
  await sleep(30);
  eq(writes, ['Line 3: 3']);
});

test('lines without a result stay silent', async () => {
  const { doc, editor, writes } = setup([null, undefined, '3']);
  doc.activeElement = editor;
  editor.fire('focus');
  await sleep(30);
  editor.selectionStart = 6;
  editor.fire('keyup');
  await sleep(30);
  eq(writes.length, 0);
});

test('focus loss clears the region and forgets the last message', async () => {
  const { doc, editor, region, writes } = setup(['1', '2', '3']);
  doc.activeElement = editor;
  editor.fire('focus');
  await sleep(30);
  editor.fire('blur');
  eq(region.value, '');
  editor.fire('focus');
  await sleep(30);
  eq(writes, ['Line 1: 1', '', 'Line 1: 1']);
});

test('blur cancels a pending announcement', async () => {
  const { doc, editor, writes } = setup(['1', '2', '3']);
  doc.activeElement = editor;
  editor.fire('input');
  editor.fire('blur');
  await sleep(30);
  eq(writes, ['']);
});

test('destroy removes every listener and cancels pending work', async () => {
  const { doc, editor, handle, writes } = setup(['1', '2', '3']);
  ok(editor.listeners() > 0 && doc.listeners() > 0);
  doc.activeElement = editor;
  editor.fire('input');
  handle.destroy();
  eq([editor.listeners(), doc.listeners()], [0, 0]);
  await sleep(30);
  editor.fire('input');
  doc.fire('selectionchange');
  await sleep(30);
  eq(writes, ['']);
});

test('the caret position decides the line number', async () => {
  const { doc, editor, writes } = setup(['one', 'two', 'three']);
  doc.activeElement = editor;
  for (const [pos, line] of [[0, 1], [5, 1], [6, 2], [15, 2], [16, 3], [27, 3]]) {
    editor.selectionStart = pos;
    editor.fire('click');
    await sleep(20);
    eq(writes[writes.length - 1], 'Line ' + line + ': ' + ['one', 'two', 'three'][line - 1], 'caret ' + pos);
  }
});

test('copy button copies its own value and names itself for screen readers', () => {
  const made = [];
  const document = {
    createElement(tag) {
      const el = new Target();
      el.tag = tag;
      el.attrs = {};
      el.setAttribute = (k, v) => { el.attrs[k] = v; };
      made.push(el);
      return el;
    }
  };
  const copied = [];
  const button = copyValueButton(document, { label: 'x = 6', value: '6', onCopy: v => copied.push(v) });
  eq([button.tag, button.type, button.className, button.textContent], ['button', 'button', 'copy-value', 'x = 6']);
  eq(button.attrs['aria-label'], 'Copy x = 6');
  button.fire('click');
  button.fire('click');
  eq(copied, ['6', '6']);
  eq(made.length, 1);
});

const base = { status: 'solved', trust: 'exact', x: [1, 2.5], xq: null, f: null, fq: null, notes: [] };

test('summary words for every status and trust level', () => {
  const words = { empty: 'Empty sheet', calc: 'Arithmetic only', false: 'A rule fails', ask: 'No free input', free: 'Unconstrained', solved: 'Solved', optimal: 'Optimal', infeasible: 'No solution', unbounded: 'Unbounded' };
  for (const [status, head] of Object.entries(words)) eq(verdictSummary({ ...base, status, trust: null }).head, head);
  eq(verdictSummary({ ...base, status: 'mystery' }).head, 'Unknown result');
  const trusts = { exact: 'proven exact', enclosed: 'proven enclosed', verified: 'verified', unproven: 'unproven' };
  for (const [trust, word] of Object.entries(trusts)) eq(verdictSummary({ ...base, trust }).trust, word);
  eq(verdictSummary({ ...base, trust: null }).trust, null);
});

test('the spoken summary is short and names the goal, the first answers and the notes', () => {
  const r = { ...base, status: 'optimal', f: 120, x: [12, 10, 3, 4, 5], notes: [{ code: 'N', text: 'one' }, { code: 'M', text: 'two' }] };
  const s = verdictSummary(r, { names: ['price', 'qty', 'cost'], goal: 'profit' });
  eq(s.text, 'Optimal, proven exact. profit 120. price 12, qty 10, cost 3, and 2 more. 2 notes.');
  eq(s.answers.length, 5);
  eq(s.answers[3].name, 'x4');
  eq(s.goal, { label: 'profit', value: '120' });
  eq(s.notes, ['one', 'two']);
  eq(verdictSummary({ ...r, notes: [{ code: 'N', text: 'one' }] }, { limit: 5 }).text, 'Optimal, proven exact. goal 120. x1 12, x2 10, x3 3, x4 4, x5 5. 1 note.');
});

test('exact forms win over floats and the format callback is applied', () => {
  const s = verdictSummary({ ...base, status: 'optimal', f: 0.5, fq: '1/2', x: [0.25, 2], xq: ['1/4', null] }, { goal: 'g', format: v => 'F' + v });
  eq(s.text, 'Optimal, proven exact. g 1/2. x1 1/4, x2 F2.');
});

test('asks and empty sheets list no answers; goals only on optimal', () => {
  eq(verdictSummary({ ...base, status: 'ask', trust: null }).answers, []);
  eq(verdictSummary({ ...base, status: 'empty', trust: null, x: [] }).text, 'Empty sheet.');
  eq(verdictSummary({ ...base, status: 'solved', f: 5 }).goal, null);
  eq(verdictSummary({ ...base, status: 'optimal', f: null }).goal, null);
  eq(verdictSummary({ ...base, status: 'infeasible', trust: 'verified', x: [] }).text, 'No solution, verified.');
});

test('the verdict announcer speaks only changes, once, after the delay', async () => {
  const region = { textContent: '' };
  const writes = [];
  const r = { get textContent() { return region.textContent; }, set textContent(v) { region.textContent = v; writes.push(v); } };
  const a = createVerdictAnnouncer({ region: r, delay: 5 });
  for (const t of ['one', 'two', 'three']) a.update(t);
  eq(writes, []);
  await sleep(30);
  eq(writes, ['three']);
  a.update('three');
  await sleep(30);
  eq(writes, ['three']);
  a.update('four');
  await sleep(30);
  eq(writes, ['three', 'four']);
  a.update('');
  a.update(null);
  await sleep(30);
  eq(writes, ['three', 'four']);
  a.reset();
  eq(r.textContent, '');
  a.update('four');
  await sleep(30);
  eq(writes, ['three', 'four', '', 'four']);
  a.update('five');
  a.destroy();
  await sleep(30);
  eq(writes.length, 4);
});

class Elem {
  constructor(attrs = {}) {
    this.attrs = { ...attrs };
    this.map = new Map();
  }
  getAttribute(k) {
    return k in this.attrs ? this.attrs[k] : null;
  }
  setAttribute(k, v) {
    this.attrs[k] = v;
  }
  addEventListener(n, f) {
    if (!this.map.has(n)) this.map.set(n, new Set());
    this.map.get(n).add(f);
  }
  removeEventListener(n, f) {
    if (this.map.has(n)) this.map.get(n).delete(f);
  }
  fire(n, event = {}) {
    for (const f of [...(this.map.get(n) || [])]) f(event);
  }
  count() {
    let c = 0;
    for (const s of this.map.values()) c += s.size;
    return c;
  }
}

test('activatable elements get focus and a role and react to Enter, Space and click', () => {
  const el = new Elem();
  const calls = [];
  const dispose = makeActivatable(el, e => calls.push(e.key || 'click'));
  eq([el.attrs.tabindex, el.attrs.role], ['0', 'button']);
  let prevented = 0;
  el.fire('keydown', { key: 'Enter', preventDefault: () => prevented++ });
  el.fire('keydown', { key: ' ', preventDefault: () => prevented++ });
  el.fire('keydown', { key: 'a', preventDefault: () => prevented++ });
  el.fire('keydown', { key: 'Tab', preventDefault: () => prevented++ });
  el.fire('click', {});
  eq(calls, ['Enter', ' ', 'click']);
  eq(prevented, 2);
  dispose();
  eq(el.count(), 0);
  el.fire('click', {});
  eq(calls.length, 3);
});

test('existing tabindex and role are kept', () => {
  const el = new Elem({ tabindex: '-1', role: 'link' });
  makeActivatable(el, () => {});
  eq([el.attrs.tabindex, el.attrs.role], ['-1', 'link']);
});

test('the plot alternative text gives range, extremes, the current point and the alternatives', () => {
  const points = [{ x: 0, y: 5, ok: true }, { x: 1, y: 2, ok: true }, { x: 2, y: 9, ok: true }, { x: 3, y: -50, ok: false }, { x: 4, y: NaN, ok: true }];
  const plot = { name: 'price', what: 'profit', label: 'Profit', points, domain: [0, 4], x0: 1, y0: 2, alts: [{ x: 2, y: 9 }] };
  eq(plotDescription(plot), 'Plot of Profit against price, from 0 to 4. Lowest 2 at price 1, highest 9 at price 2. Current price 1 gives 2. 1 other solution is marked.');
  eq(plotDescription({ ...plot, alts: [{}, {}] }).endsWith('2 other solutions are marked.'), true);
  eq(plotDescription({ ...plot, alts: [] }).includes('marked'), false);
  eq(plotDescription({ ...plot, x0: NaN }).includes('Current'), false);
  eq(plotDescription({ ...plot, label: undefined }).startsWith('Plot of profit against price'), true);
  eq(plotDescription({ ...plot, label: undefined, what: undefined, name: undefined }).startsWith('Plot of the result against x'), true);
  eq(plotDescription({ ...plot, points: points.map(p => ({ ...p, ok: false })) }).includes('No point in this range satisfies every rule.'), true);
  eq(plotDescription({ ...plot }, { format: v => '<' + v + '>' }).startsWith('Plot of Profit against price, from <0> to <4>.'), true);
});

test('non finite samples never become the extremes, and missing alternatives are fine', () => {
  const points = [{ x: 0, y: NaN, ok: true }, { x: 1, y: Infinity, ok: true }, { x: 2, y: 4, ok: true }, { x: 3, y: 6, ok: true }];
  const text = plotDescription({ name: 'a', what: 'w', points, domain: [0, 3], x0: 2, y0: 4 });
  eq(text, 'Plot of w against a, from 0 to 3. Lowest 4 at a 2, highest 6 at a 3. Current a 2 gives 4.');
});

test('no plot gives no text', () => {
  eq(plotDescription(null), '');
  eq(plotDescription({ points: [] }), '');
  eq(plotDescription({ domain: [0, 1] }), '');
});
