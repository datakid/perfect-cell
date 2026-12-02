import { test, eq, ok } from '../lib/t.mjs';
import { attachLineAnnouncements, copyValueButton } from '../../src/ui/a11y.js';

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
