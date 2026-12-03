import { test, eq, ok, throws } from '../lib/t.mjs';
import { createSheets, KEY, BAD_KEY, LIMITS } from '../../src/ui/sheets.js';

function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  const store = {
    map,
    failWrites: false,
    failReads: false,
    getItem(k) {
      if (store.failReads) throw new Error('blocked');
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (store.failWrites) throw new Error('quota');
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    }
  };
  return store;
}

const counter = () => {
  let n = 0;
  return () => 'id' + n++;
};
const open = (storage, extra = {}) => createSheets(storage, { now: () => 1000, makeId: counter(), ...extra });
const saved = storage => JSON.parse(storage.map.get(KEY));
const names = sheets => sheets.list().map(s => s.name);

test('a fresh store holds one empty sheet and writes it down', () => {
  const st = memory();
  const sheets = open(st);
  eq(sheets.list().length, 1);
  eq([sheets.active.name, sheets.active.text], ['Sheet 1', '']);
  eq(saved(st).v, 1);
  eq(saved(st).sheets.length, 1);
  eq(sheets.dirty, false);
});

test('the legacy single sheet and previous sheet are migrated and left in place', () => {
  const st = memory({ 'pc.sheet': 'x = 1', 'pc.prev': 'y = 2' });
  const sheets = open(st);
  eq(names(sheets), ['Sheet 1', 'Previous sheet']);
  eq(sheets.active.text, 'x = 1');
  eq(st.map.get('pc.sheet'), 'x = 1');
  eq(st.map.get('pc.prev'), 'y = 2');
  eq(sheets.select(sheets.list()[1].id), 'y = 2');
});

test('migration skips blank and identical previous sheets', () => {
  eq(names(open(memory({ 'pc.sheet': 'same', 'pc.prev': 'same' }))), ['Sheet 1']);
  const blank = open(memory({ 'pc.sheet': '   ', 'pc.prev': '' }));
  eq([names(blank), blank.active.text], [['Sheet 1'], '']);
  const only = open(memory({ 'pc.prev': 'old' }));
  eq([names(only), only.active.text], [['Previous sheet'], 'old']);
});

test('sheets survive a reload with their order and the active one', () => {
  const st = memory();
  const a = open(st);
  a.edit('first');
  a.create('Second', 'two');
  a.create('Third', 'three');
  a.select(a.list()[1].id);
  const b = open(st);
  eq(names(b), ['Sheet 1', 'Second', 'Third']);
  eq([b.active.name, b.active.text], ['Second', 'two']);
  eq(b.list().map(s => s.length), [5, 3, 5]);
});

test('edits are saved and undo history is per sheet and survives replacing the text', () => {
  const st = memory();
  const s = open(st);
  s.edit('a');
  s.edit('ab');
  s.edit('EXAMPLE');
  eq(saved(st).sheets[0].text, 'EXAMPLE');
  eq(s.undo(), 'ab');
  eq(saved(st).sheets[0].text, 'ab');
  eq(s.undo(), 'a');
  eq(s.redo(), 'ab');
  const other = s.create('Other', 'z').id;
  s.edit('zz');
  eq(s.undo(), 'z');
  s.select(s.list()[0].id);
  eq(s.active.text, 'ab');
  eq(s.undo(), 'a');
  s.select(other);
  eq(s.history.canUndo, false);
  eq(s.history.canRedo, true);
});

test('history is not persisted', () => {
  const st = memory();
  const s = open(st);
  s.edit('a');
  s.edit('b');
  const again = open(st);
  eq(again.active.text, 'b');
  eq(again.history.canUndo, false);
});

test('names are cleaned, limited and unique ignoring case', () => {
  const s = open(memory());
  s.create('  Plan\tA\n ', '');
  s.create('plan a', '');
  s.create('PLAN A', '');
  eq(names(s), ['Sheet 1', 'Plan A', 'plan a 2', 'PLAN A 3']);
  s.create('', '');
  s.create('   ', '');
  eq(names(s).slice(4), ['Sheet 5', 'Sheet 6']);
  const long = s.create('x'.repeat(100), '').id;
  eq(s.list().find(i => i.id === long).name.length, LIMITS.nameLength);
  s.create('x'.repeat(100), '');
  const twin = s.list()[s.list().length - 1].name;
  ok(twin.length <= LIMITS.nameLength && twin.endsWith(' 2'));
});

test('control characters in names become spaces', () => {
  const s = open(memory());
  s.create('a\u0000b\u0007c\u007fd', '');
  eq(s.active.name, 'a b c d');
});

test('a removed sheet leaves no history behind for a reused id', () => {
  const ids = ['a', 'b', 'a'];
  const s = createSheets(memory(), { makeId: () => ids.shift() });
  s.edit('one');
  s.edit('two');
  s.create('Second', 'x');
  s.remove('a');
  s.create('Third', 'fresh');
  eq(s.active.id, 'a');
  eq(s.history.canUndo, false);
  eq(s.history.value, 'fresh');
});

test('rename keeps names unique, ignores blanks and allows the same name', () => {
  const s = open(memory());
  const a = s.list()[0].id;
  const b = s.create('B', '').id;
  s.rename(b, 'sheet 1');
  eq(s.list().find(i => i.id === b).name, 'sheet 1 2');
  s.rename(a, 'Sheet 1');
  eq(s.list().find(i => i.id === a).name, 'Sheet 1');
  s.rename(a, '   ');
  eq(s.list().find(i => i.id === a).name, 'Sheet 1');
  eq(s.rename('nope', 'x'), { ok: false, error: 'NOT_FOUND' });
});

test('the sheet count is limited', () => {
  const s = open(memory());
  for (let i = 1; i < LIMITS.sheets; i++) eq(s.create('n' + i, '').ok, true);
  eq(s.list().length, LIMITS.sheets);
  eq(s.create('one more', ''), { ok: false, error: 'LIMIT_SHEETS' });
  eq(s.openShared('brand new text'), { ok: false, error: 'LIMIT_SHEETS' });
  eq(s.duplicate(s.list()[0].id), { ok: false, error: 'LIMIT_SHEETS' });
  eq(s.list().length, LIMITS.sheets);
});

test('oversized text is kept in memory but not written', () => {
  const st = memory();
  const s = open(st);
  s.edit('small');
  const r = s.edit('x'.repeat(LIMITS.textLength + 1));
  eq(r, { ok: false, error: 'TOO_LONG' });
  eq(s.dirty, true);
  eq(s.active.text.length, LIMITS.textLength + 1);
  eq(saved(st).sheets[0].text, 'small');
  eq(s.edit('fine again').ok, true);
  eq(s.dirty, false);
});

test('a store that is too large keeps the last good copy', () => {
  const st = memory();
  const s = open(st);
  s.edit('keep me');
  for (let i = 0; i < 9; i++) s.create('big' + i, 'y'.repeat(LIMITS.textLength));
  const last = s.create('overflow', 'y'.repeat(LIMITS.textLength));
  eq(last.ok, false);
  eq(last.error, 'TOO_LARGE');
  eq(s.dirty, true);
  ok(saved(st).sheets.some(x => x.text === 'keep me'));
  ok(s.list().some(x => x.name === 'overflow'));
});

test('opening a shared sheet adds it and never overwrites a saved one', () => {
  const st = memory();
  const s = open(st);
  s.edit('mine');
  const r = s.openShared('theirs');
  eq([r.ok, r.existed], [true, false]);
  eq(names(s), ['Sheet 1', 'Shared sheet']);
  eq(s.active.text, 'theirs');
  eq(saved(st).sheets[0].text, 'mine');
  const r2 = s.openShared('theirs');
  eq([r2.existed, r2.id], [true, r.id]);
  eq(s.list().length, 2);
  const r3 = s.openShared('mine');
  eq([r3.existed, s.active.text], [true, 'mine']);
  s.openShared('another');
  eq(names(s), ['Sheet 1', 'Shared sheet', 'Shared sheet 2']);
});

test('a storage that refuses writes never loses the current sheet', () => {
  const st = memory();
  const s = open(st);
  st.failWrites = true;
  eq(s.edit('typed while blocked'), { ok: false, error: 'STORAGE' });
  eq(s.dirty, true);
  eq(s.active.text, 'typed while blocked');
  eq(s.create('Two', 'more').ok, false);
  eq(s.active.text, 'more');
  st.failWrites = false;
  eq(s.flush().ok, true);
  eq(s.dirty, false);
  const again = open(st);
  eq(names(again), ['Sheet 1', 'Two']);
  eq(again.active.text, 'more');
});

test('a storage that refuses reads starts empty without throwing', () => {
  const st = memory({ 'pc.sheet': 'hidden' });
  st.failReads = true;
  const s = open(st);
  eq([s.active.name, s.active.text], ['Sheet 1', '']);
  const none = createSheets({}, { makeId: counter() });
  eq(none.list().length, 1);
  eq(none.edit('x').error, 'STORAGE');
  const nothing = createSheets(null, { makeId: counter() });
  eq(nothing.edit('y').ok, false);
  eq(nothing.active.text, 'y');
});

test('corrupted or malformed data is kept aside and replaced', () => {
  const bad = [
    '{not json',
    '[]',
    'null',
    JSON.stringify({ v: 2, active: 'a', sheets: [{ id: 'a', name: 'n', text: 't' }] }),
    JSON.stringify({ v: 1, active: 'a', sheets: [] }),
    JSON.stringify({ v: 1, active: 'zzz', sheets: [{ id: 'a', name: 'n', text: 't' }] }),
    JSON.stringify({ v: 1, active: 'a', sheets: [{ id: 'a', name: 'n', text: 't' }, { id: 'a', name: 'm', text: 'u' }] }),
    JSON.stringify({ v: 1, active: 'a', sheets: [{ id: 'a', name: 5, text: 't' }] }),
    JSON.stringify({ v: 1, active: 'a', sheets: [{ id: 'a', name: 'n', text: null }] }),
    JSON.stringify({ v: 1, active: 'a', sheets: [null] }),
    JSON.stringify({ v: 1, active: 5, sheets: [{ id: 'a', name: 'n', text: 't' }] })
  ];
  for (const raw of bad) {
    const st = memory({ [KEY]: raw, 'pc.sheet': 'legacy' });
    const s = open(st);
    eq(st.map.get(BAD_KEY), raw, raw);
    eq([s.list().length, s.active.text], [1, 'legacy']);
    eq(saved(st).v, 1);
  }
});

test('valid stored data is read back faithfully, with bad dates repaired', () => {
  const raw = JSON.stringify({ v: 1, active: 'b', sheets: [{ id: 'a', name: 'One', text: 'x', updated: 5 }, { id: 'b', name: ' Two ', text: 'y', updated: 'soon' }] });
  const s = open(memory({ [KEY]: raw }));
  eq(s.list().map(i => [i.id, i.name, i.updated, i.active]), [['a', 'One', 5, false], ['b', 'Two', 0, true]]);
});

test('removing sheets picks a neighbour and never leaves the store empty', () => {
  const s = open(memory());
  const a = s.list()[0].id;
  const b = s.create('B', 'b').id;
  const c = s.create('C', 'c').id;
  s.edit('c2');
  s.remove(c);
  eq(s.active.id, b);
  eq(s.remove('missing'), { ok: false, error: 'NOT_FOUND' });
  s.remove(a);
  eq([s.list().length, s.active.id], [1, b]);
  s.remove(b);
  eq([s.list().length, s.active.name, s.active.text], [1, 'Sheet 1', '']);
  eq(s.history.canUndo, false);
});

test('removing a background sheet keeps the active one', () => {
  const s = open(memory());
  const a = s.list()[0].id;
  const b = s.create('B', 'b').id;
  s.remove(a);
  eq(s.active.id, b);
});

test('duplicate copies text under a new name and selects it', () => {
  const s = open(memory());
  s.edit('copy me');
  const r = s.duplicate(s.list()[0].id);
  eq(r.ok, true);
  eq([s.active.name, s.active.text], ['Sheet 1 copy', 'copy me']);
  eq(s.duplicate('missing'), { ok: false, error: 'NOT_FOUND' });
});

test('select persists the active sheet and unknown ids are ignored', () => {
  const st = memory();
  const s = open(st);
  const a = s.list()[0].id;
  const b = s.create('B', 'bb').id;
  eq(s.select(a), '');
  eq(saved(st).active, a);
  eq(s.select('nope'), null);
  eq(s.active.id, a);
  eq(s.select(b), 'bb');
});

test('markup and unicode are stored raw and read back unchanged', () => {
  const st = memory();
  const s = open(st);
  const text = '<script>alert(1)</script>\n"q" & é 😀 \ud800 \u0000';
  s.edit(text);
  s.rename(s.list()[0].id, '<b>name</b>');
  const again = open(st);
  eq(again.active.text, text);
  eq(again.active.name, '<b>name</b>');
});

test('edit requires text and exposes copies, not internals', () => {
  const s = open(memory());
  throws(() => s.edit(5), /text/);
  const view = s.active;
  view.text = 'tampered';
  eq(s.active.text, '');
  s.list()[0].name = 'x';
  eq(s.list()[0].name, 'Sheet 1');
});

test('ids stay unique and a stuck id source is reported', () => {
  const s = createSheets(memory(), { makeId: () => 'same' });
  throws(() => s.create('again', ''), /unique sheet id/);
  const t = open(memory());
  const ids = new Set();
  for (let i = 0; i < 20; i++) ids.add(t.create('n' + i, '').id);
  eq(ids.size, 20);
});

test('default ids are unique across many sheets and reloads', () => {
  const st = memory();
  const a = createSheets(st);
  const ids = new Set(a.list().map(i => i.id));
  for (let i = 0; i < 30; i++) ids.add(a.create('n' + i, '').id);
  const b = createSheets(st);
  for (let i = 0; i < 10; i++) ids.add(b.create('m' + i, '').id);
  eq(ids.size, 41);
});
