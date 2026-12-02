const FORMULA = /^(?:[\t\r\n]|[\s\uFEFF]*[=+\-@])/u;

export function exportCSV(rows, { spreadsheetSafe = true } = {}) {
  const field = input => {
    let s = input == null ? '' : String(input);
    if (spreadsheetSafe && typeof input === 'string' && FORMULA.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return rows.map(row => row.map(field).join(',')).join('\r\n') + (rows.length ? '\r\n' : '');
}
