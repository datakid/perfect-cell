import { test, eq } from '../lib/t.mjs';
import { createSheets } from '../../src/ui/sheets.js';

const storage = () => {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => void map.set(k, String(v)) };
};
const texts = store => JSON.parse(store.getItem('pc.sheets')).sheets.map(s => s.text).sort();
const pair = seed => {
  const store = storage();
  const first = createSheets(store);
  first.edit(seed);
  return [store, first, createSheets(store)];
};

test('a sheet made in another tab survives a save from this one', () => {
  const [store, a, b] = pair('start');
  b.create('', 'made in b');
  a.edit('typed in a');
  eq(texts(store), ['made in b', 'typed in a']);
});

test('an idle tab does not write its old text over a newer one', () => {
  const [store, a, b] = pair('start');
  a.create('', 'second');
  const first = b.list()[0].id;
  b.edit('start, changed in b');
  a.edit('second, changed in a');
  eq(texts(store), ['second, changed in a', 'start, changed in b']);
  eq(a.select(first), 'start, changed in b');
});

test('the open sheet of an idle tab is not written back over a newer text', () => {
  const [store, a, b] = pair('start');
  b.edit('changed in b');
  a.rename(a.list()[0].id, 'Named in a');
  eq(texts(store), ['changed in b']);
});

test('two tabs editing one sheet keep both texts', () => {
  const [store, a, b] = pair('start');
  b.edit('from b');
  a.edit('from a');
  eq(texts(store), ['from a', 'from b']);
  b.edit('from b again');
  a.edit('from a again');
  eq(JSON.parse(store.getItem('pc.sheets')).sheets.length, 3);
});

test('a sheet deleted in one tab stays deleted', () => {
  const [store, a, b] = pair('keep');
  const { id } = a.create('', 'doomed');
  b.create('', 'other');
  a.remove(id);
  b.edit('other, changed');
  eq(texts(store), ['keep', 'other, changed']);
});
