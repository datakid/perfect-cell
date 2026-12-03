import { test, eq, ok } from '../lib/t.mjs';
import { exportCSV, resultRows, RESULT_HEADER, printDocument, downloadFile } from '../../src/ui/export.js';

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

const SHEET = 'price = 12\nqty = ? \nmaximize profit\n\n-x <= 5';
const LINES = [
  { k: 'val', value: 12 },
  { k: 'unk', value: 0.5, valueQ: '1/2', unit: 'kg', was: 3, shown: 'arrow' },
  { k: 'obj', dir: 1 },
  { k: 'none' },
  { k: 'con', cons: [{ l: -1, r: 5, op: '<', ok: true, tight: false }, { l: 2, r: 1, op: '<', ok: false, tight: false }], diag: { message: 'broken' } }
];

test('result rows carry one row per sheet line under a fixed header', () => {
  const rows = resultRows(SHEET, LINES);
  eq(rows[0], ['line', 'text', 'kind', 'value', 'exact', 'unit', 'ok', 'message']);
  eq(RESULT_HEADER, rows[0]);
  eq(rows.length, 6);
  eq(rows[1], [1, 'price = 12', 'val', 12, '', '', '', '']);
  eq(rows[2], [2, 'qty = ? ', 'unk', 0.5, '1/2', 'kg', '', '']);
  eq(rows[3], [3, 'maximize profit', 'obj', '', '', '', '', '']);
  eq(rows[4], [4, '', 'none', '', '', '', '', '']);
  eq(rows[5], [5, '-x <= 5', 'con', '', '', '', false, 'broken']);
});

test('missing line views and empty sheets are handled', () => {
  eq(resultRows('a\nb', []).slice(1).map(r => r[2]), ['none', 'none']);
  eq(resultRows('', []).length, 2);
  eq(resultRows('x', [{ k: 'con', cons: [] }])[1][6], '');
  eq(resultRows('x', [{ k: 'con', cons: [{ ok: true }, { ok: true }] }])[1][6], true);
  eq(resultRows('x', [{ k: 'val', value: Infinity }])[1][3], Infinity);
  eq(resultRows('x', [{ k: 'val', value: 'text' }])[1][3], '');
});

test('csv of results: numbers are not defused, text is, plain tokens stay readable', () => {
  const csv = exportCSV(resultRows('-x <= 5\nv', [{ k: 'con' }, { k: 'val', value: -4.5 }]));
  eq(csv.split('\r\n')[1], '"1","\'-x <= 5","con","","","","",""');
  eq(csv.split('\r\n')[2], '"2","v","val","-4.5","","","",""');
  eq(exportCSV([['-Infinity', 'Infinity', 'NaN', -Infinity, NaN]]), '"-Infinity","Infinity","NaN","-Infinity","NaN"\r\n');
  eq(exportCSV([['-Infinity ', '-Infinityx']]), '"\'-Infinity ","\'-Infinityx"\r\n');
});

test('csv of results round trips exactly with the safe mode off', () => {
  const sheet = 'a, "quoted" line\n=cmd|x\nx = 1';
  const rows = resultRows(sheet, [{ k: 'def', value: 1 }, { k: 'err', diag: { message: 'bad, "very"' } }, { k: 'val', value: -0.1 }]);
  const parsed = parseCSV(exportCSV(rows, { spreadsheetSafe: false }));
  eq(parsed.length, rows.length);
  eq(parsed.slice(1).map(r => r[1]), sheet.split('\n'));
  eq(parsed[2][7], 'bad, "very"');
  eq(Number(parsed[3][3]), -0.1);
  eq(Number(parsed[1][3]), 1);
});

test('the print document escapes every piece of user text', () => {
  const evil = '<script>alert(1)</script> & "q" \'s\'';
  const html = printDocument({
    title: evil,
    sheet: evil + '\nline two',
    lines: [{ k: 'err', diag: { message: evil } }, { k: 'val', value: 2, unit: '<u>' }],
    summary: { head: evil, trust: evil, goal: { label: evil, value: evil }, answers: [{ name: evil, value: evil }], notes: [evil] }
  });
  ok(!html.includes('<script>') && !html.includes('<u>'));
  ok(!html.includes('alert(1)</script>'));
  ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;q&quot; &#39;s&#39;'));
  eq(html.split('&lt;script&gt;').length - 1, 11);
});

test('the print document shows the sheet, the results and the verdict', () => {
  const html = printDocument({
    sheet: 'price = 12\nmaximize profit\nx <= 5',
    lines: [{ k: 'val', value: 12, valueQ: '12' }, { k: 'obj' }, { k: 'con', cons: [{ ok: true }, { ok: false }] }],
    summary: { head: 'Optimal', trust: 'proven exact', goal: { label: 'profit', value: '120' }, answers: [{ name: 'price', value: '12' }], notes: ['one note'] },
    format: v => 'F' + v
  });
  for (const part of ['<h1>Perfect Cell</h1>', '>price = 12<', '>maximize profit<', '>x &lt;= 5<', '<td class="n">3</td>', '>12<', '✓ ✗', '<h2>Verdict</h2>', 'Optimal (proven exact)', 'profit: <b>120</b>', 'price = 12', 'one note']) ok(html.includes(part), part);
  ok(html.startsWith('<!doctype html>') && html.includes('@media print') && html.includes('lang="en"'));
  ok(printDocument({ sheet: 'x', lines: [{ k: 'val', value: 3 }], format: v => 'F' + v }).includes('>F3<'));
  ok(!printDocument({ sheet: 'x', lines: [] }).includes('Verdict'));
  ok(printDocument({ sheet: 'x', lines: [{ k: 'err' }] }).includes('>error<'));
  ok(printDocument({ sheet: 'x', lines: [{ k: 'val', value: 3, valueQ: '3', unit: 'kg' }] }).includes('>3 kg<'));
});

test('download builds a blob link, clicks it and cleans up', async () => {
  const log = [];
  const anchor = { click: () => log.push('click'), remove: () => log.push('remove') };
  const document = { createElement: tag => { log.push('create ' + tag); return anchor; }, body: { append: a => log.push(a === anchor ? 'append' : 'wrong') } };
  let blob;
  const urlApi = { createObjectURL: b => { blob = b; return 'blob:x'; }, revokeObjectURL: u => log.push('revoke ' + u) };
  const url = downloadFile(document, { name: 'sheet.csv', type: 'text/csv', text: 'a,b' }, urlApi);
  eq(url, 'blob:x');
  eq([anchor.href, anchor.download, anchor.rel], ['blob:x', 'sheet.csv', 'noopener']);
  eq([blob.type, await blob.text()], ['text/csv', 'a,b']);
  eq(log.slice(0, 4), ['create a', 'append', 'click', 'remove']);
  await new Promise(r => setTimeout(r, 5));
  eq(log[4], 'revoke blob:x');
});
