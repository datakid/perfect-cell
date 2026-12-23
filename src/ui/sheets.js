import { createHistory } from './history.js';

export const KEY = 'pc.sheets';
export const BAD_KEY = 'pc.sheets.bad';
export const LIMITS = { sheets: 50, nameLength: 60, textLength: 200000, totalLength: 1500000 };

const clean = (name, fallback) => {
  const s = String(name == null ? '' : name).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITS.nameLength).trim();
  return s || fallback;
};

function valid(data) {
  if (!data || data.v !== 1 || !Array.isArray(data.sheets) || !data.sheets.length || typeof data.active !== 'string') return false;
  const ids = new Set();
  for (const s of data.sheets) {
    if (!s || typeof s.id !== 'string' || typeof s.name !== 'string' || typeof s.text !== 'string' || ids.has(s.id)) return false;
    ids.add(s.id);
  }
  return ids.has(data.active);
}

export function createSheets(storage, { now = Date.now, makeId } = {}) {
  let counter = 0;
  const newId = makeId || (() => 's' + now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 6));
  const safe = (fn, fallback) => {
    try {
      return fn();
    } catch {
      return fallback;
    }
  };
  const read = key => safe(() => storage.getItem(key), null);

  let sheets = [], active = null, dirty = false;
  const histories = new Map();
  const seen = new Map();
  const gone = new Set();
  const tab = Math.random().toString(36).slice(2, 8);

  const uniqueName = (base, skip) => {
    const taken = new Set(sheets.filter(s => s.id !== skip).map(s => s.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; ; n++) {
      const tail = ' ' + n;
      const candidate = base.slice(0, LIMITS.nameLength - tail.length).trimEnd() + tail;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  };

  const find = id => sheets.find(s => s.id === id);
  const freshId = () => {
    for (let i = 0; i < 100; i++) {
      const id = newId();
      if (!find(id)) return id;
    }
    throw new Error('Could not make a unique sheet id');
  };
  const make = (name, text) => ({ id: freshId(), name: uniqueName(clean(name, 'Sheet ' + (sheets.length + 1))), text, updated: now() });
  const current = () => find(active);
  const historyOf = sheet => {
    if (!histories.has(sheet.id)) histories.set(sheet.id, createHistory(sheet.text, { limit: 200 }));
    return histories.get(sheet.id);
  };

  const remember = s => seen.set(s.id, { text: s.text, name: s.name });

  const keepOther = (mine, theirs) => {
    const id = mine.id + '~' + tab;
    const copy = find(id);
    if (copy) copy.text = theirs.text;
    else if (!gone.has(id) && sheets.length < LIMITS.sheets) sheets.push({ id, name: uniqueName(clean(mine.name + ' (other tab)', 'Sheet')), text: theirs.text, updated: now() });
  };

  const adopt = (mine, theirs) => {
    mine.text = theirs.text;
    mine.updated = theirs.updated;
    if (histories.has(mine.id)) histories.get(mine.id).push(theirs.text);
  };

  const merge = () => {
    const held = new Map();
    const data = safe(() => JSON.parse(storage.getItem(KEY)), null);
    if (!valid(data)) return held;
    if (Array.isArray(data.gone)) data.gone.forEach(id => typeof id === 'string' && gone.add(id));
    gone.delete(active);
    sheets = sheets.filter(s => !gone.has(s.id));
    for (const theirs of data.sheets) {
      if (gone.has(theirs.id)) continue;
      const mine = find(theirs.id);
      if (!mine) {
        const added = { id: theirs.id, name: clean(theirs.name, 'Sheet'), text: theirs.text, updated: theirs.updated };
        sheets.push(added);
        remember(added);
        continue;
      }
      const base = seen.get(mine.id);
      if (!base) continue;
      if (theirs.name !== base.name && mine.name === base.name) mine.name = clean(theirs.name, mine.name);
      if (theirs.text === base.text || theirs.text === mine.text) continue;
      if (mine.text !== base.text) keepOther(mine, theirs);
      else if (mine.id !== active) adopt(mine, theirs);
      else held.set(mine.id, theirs);
    }
    return held;
  };

  const persist = () => {
    const held = merge();
    const written = sheets.map(s => (held.has(s.id) ? { ...s, text: held.get(s.id).text, updated: held.get(s.id).updated } : s));
    const payload = JSON.stringify({ v: 1, active, sheets: written, gone: [...gone].slice(-200) });
    if (payload.length > LIMITS.totalLength) {
      dirty = true;
      return { ok: false, error: 'TOO_LARGE' };
    }
    try {
      storage.setItem(KEY, payload);
    } catch {
      dirty = true;
      return { ok: false, error: 'STORAGE' };
    }
    written.forEach(s => held.has(s.id) || remember(s));
    dirty = false;
    return { ok: true };
  };

  const view = s => ({ id: s.id, name: s.name, text: s.text, updated: s.updated });

  const restore = () => {
    const raw = read(KEY);
    if (raw != null) {
      const data = safe(() => JSON.parse(raw), null);
      if (valid(data)) {
        sheets = data.sheets.map(s => ({ id: s.id, name: clean(s.name, 'Sheet'), text: s.text, updated: Number.isFinite(s.updated) ? s.updated : 0 }));
        active = data.active;
        sheets.forEach(remember);
        if (Array.isArray(data.gone)) data.gone.forEach(id => typeof id === 'string' && gone.add(id));
        return;
      }
      safe(() => storage.setItem(BAD_KEY, raw), null);
    }
    sheets = [];
    const legacy = read('pc.sheet'), previous = read('pc.prev');
    if (typeof legacy === 'string' && legacy.trim()) sheets.push(make('Sheet 1', legacy));
    if (typeof previous === 'string' && previous.trim() && previous !== legacy) sheets.push(make('Previous sheet', previous));
    if (!sheets.length) sheets.push(make('Sheet 1', ''));
    active = sheets[0].id;
    persist();
  };

  restore();

  return {
    get active() {
      return view(current());
    },
    get dirty() {
      return dirty;
    },
    get history() {
      return historyOf(current());
    },
    list() {
      return sheets.map(s => ({ id: s.id, name: s.name, updated: s.updated, length: s.text.length, active: s.id === active }));
    },
    select(id) {
      persist();
      const s = find(id);
      if (!s) return null;
      active = id;
      persist();
      return s.text;
    },
    edit(text) {
      if (typeof text !== 'string') throw new TypeError('A sheet is text');
      const s = current();
      const h = historyOf(s);
      s.text = text;
      s.updated = now();
      h.push(text);
      if (text.length > LIMITS.textLength) {
        dirty = true;
        return { ok: false, error: 'TOO_LONG' };
      }
      return persist();
    },
    undo() {
      const s = current();
      const text = historyOf(s).undo();
      s.text = text;
      s.updated = now();
      persist();
      return text;
    },
    redo() {
      const s = current();
      const text = historyOf(s).redo();
      s.text = text;
      s.updated = now();
      persist();
      return text;
    },
    create(name, text = '') {
      if (sheets.length >= LIMITS.sheets) return { ok: false, error: 'LIMIT_SHEETS' };
      const s = make(name, text);
      sheets.push(s);
      active = s.id;
      return { ...persist(), id: s.id };
    },
    openShared(text) {
      const same = sheets.find(s => s.text === text);
      if (same) {
        active = same.id;
        return { ...persist(), id: same.id, existed: true };
      }
      if (sheets.length >= LIMITS.sheets) return { ok: false, error: 'LIMIT_SHEETS' };
      const s = make('Shared sheet', text);
      sheets.push(s);
      active = s.id;
      return { ...persist(), id: s.id, existed: false };
    },
    rename(id, name) {
      const s = find(id);
      if (!s) return { ok: false, error: 'NOT_FOUND' };
      s.name = uniqueName(clean(name, s.name), id);
      return persist();
    },
    duplicate(id) {
      const s = find(id);
      if (!s) return { ok: false, error: 'NOT_FOUND' };
      return this.create(s.name + ' copy', s.text);
    },
    remove(id) {
      const i = sheets.findIndex(s => s.id === id);
      if (i < 0) return { ok: false, error: 'NOT_FOUND' };
      sheets.splice(i, 1);
      histories.delete(id);
      gone.add(id);
      if (!sheets.length) sheets.push(make('Sheet 1', ''));
      if (!find(active)) active = sheets[Math.min(i, sheets.length - 1)].id;
      return persist();
    },
    flush() {
      return persist();
    }
  };
}
