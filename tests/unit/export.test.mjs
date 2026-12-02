import { test, eq } from '../lib/t.mjs';
import { exportCSV } from '../../src/ui/export.js';

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false, i = 0;
  while (i < text.length) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i += 2; continue; }
      if (c === '"') { quoted = false; i++; continue; }
      field += c; i++;
    } else if (c === '"') { quoted = true; i++; }
    else if (c === ',') { row.push(field); field = ''; i++; }
    else if (c === '\r' && text[i + 1] === '\n') { row.push(field); rows.push(row); row = []; field = ''; i += 2; }
    else { field += c; i++; }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

test('every field is quoted and rows end with CRLF', () => {
  eq(exportCSV([['name', 'value'], ['x', 5]]), '"name","value"\r\n"x","5"\r\n');
});

test('no rows give an empty file', () => {
  eq(exportCSV([]), '');
});

test('quotes, commas and newlines survive inside fields', () => {
  eq(exportCSV([['a,b', 'say "hi"', 'two\nlines']]), '"a,b","say ""hi""","two\nlines"\r\n');
});

test('missing values become empty fields', () => {
  eq(exportCSV([[null, undefined, '']]), '"","",""\r\n');
});

test('formula like text is defused by default, numbers are not', () => {
  eq(exportCSV([['=1+1', '+SUM(A1)', '-2', '@x', ' =A1', '\tcmd', 'ok', -5, 0]]), '"\'=1+1","\'+SUM(A1)","\'-2","\'@x","\' =A1","\'\tcmd","ok","-5","0"\r\n');
});

test('the safe mode can be switched off for an exact round trip', () => {
  eq(exportCSV([['=1+1']], { spreadsheetSafe: false }), '"=1+1"\r\n');
});

test('random rows round trip with safe mode off', () => {
  const rand = rng(31);
  const pool = ['a', ' ', ',', '"', '\n', '\r\n', '=', '-', 'é', '😀', '', ',,', '""', '\r'];
  for (let t = 0; t < 300; t++) {
    const rows = Array.from({ length: 1 + Math.floor(rand() * 5) }, () => Array.from({ length: 1 + Math.floor(rand() * 4) }, () => {
      let s = '';
      for (let k = Math.floor(rand() * 6); k > 0; k--) s += pool[Math.floor(rand() * pool.length)];
      return s;
    }));
    const widths = new Set(rows.map(r => r.length));
    if (widths.size !== 1) continue;
    eq(parseCSV(exportCSV(rows, { spreadsheetSafe: false })), rows, 'case ' + t);
  }
});
