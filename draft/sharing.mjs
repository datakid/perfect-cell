export function sheetLink(url, sheet, maxLength = 8192) {
  const link = new URL(url);
  link.hash = new URLSearchParams({ pc: '1', sheet: JSON.stringify(sheet) }).toString();
  if (link.href.length > maxLength) return null;
  return link.href;
}

export function readSheetLink(hash, maxLength = 8192) {
  if (hash.length > maxLength) return null;
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  if (params.getAll('pc').length !== 1 || params.get('pc') !== '1' || params.getAll('sheet').length !== 1) return null;
  try {
    const data = JSON.parse(params.get('sheet'));
    return typeof data === 'string' ? data : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

export function exportCSV(rows, { spreadsheetSafe = true } = {}) {
  const field = input => {
    let s = input == null ? '' : String(input);
    if (spreadsheetSafe && typeof input === 'string' && /^(?:[\t\r\n]|[\s\uFEFF]*[=+\-@])/u.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return rows.map(row => row.map(field).join(',')).join('\r\n') + (rows.length ? '\r\n' : '');
}

export function createHistory(initial, { limit = 100 } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid history limit');
  const past = [], future = [];
  let current = initial;
  return {
    get value() { return current; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    push(next) {
      if (next === current) return current;
      past.push(current);
      if (past.length > limit) past.shift();
      future.length = 0;
      current = next;
      return current;
    },
    undo() {
      if (past.length) { future.push(current); current = past.pop(); }
      return current;
    },
    redo() {
      if (future.length) { past.push(current); current = future.pop(); }
      return current;
    }
  };
}
