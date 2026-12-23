const FORMULA = /^(?:[\t\r\n]|[\s\uFEFF]*[=+\-@])/u;
const PLAIN = new Set(['Infinity', '-Infinity', 'NaN']);

export function exportCSV(rows, { spreadsheetSafe = true } = {}) {
  const field = input => {
    let s = input == null ? '' : String(input);
    if (spreadsheetSafe && typeof input === 'string' && FORMULA.test(s) && !PLAIN.has(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return rows.map(row => row.map(field).join(',')).join('\r\n') + (rows.length ? '\r\n' : '');
}

export const RESULT_HEADER = ['line', 'text', 'kind', 'value', 'exact', 'unit', 'ok', 'message'];

export function resultRows(sheet, lines) {
  const rows = [RESULT_HEADER];
  sheet.split('\n').forEach((text, i) => {
    const view = lines[i] || { k: 'none' };
    const ok = view.cons && view.cons.length ? view.cons.every(c => c.ok) : '';
    rows.push([i + 1, text, view.k, typeof view.value === 'number' ? view.value : '', view.valueQ || '', view.unit || '', ok, view.diag && view.diag.message ? view.diag.message : '']);
  });
  return rows;
}

const escapeHtml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function lineResult(view, format) {
  if (!view) return '';
  if (view.k === 'err') return view.diag && view.diag.message ? view.diag.message : 'error';
  if (view.cons && view.cons.length) return view.cons.map(c => (c.ok ? '✓' : '✗')).join(' ');
  if (typeof view.value === 'number') return (view.valueQ || format(view.value)) + (view.unit ? ' ' + view.unit : '');
  return '';
}

export function printDocument({ title = 'Perfect Cell', sheet, lines, summary, format = String }) {
  const rows = sheet.split('\n').map((text, i) => '<tr><td class="n">' + (i + 1) + '</td><td class="t">' + escapeHtml(text) + '</td><td class="r">' + escapeHtml(lineResult(lines[i], format)) + '</td></tr>').join('');
  const answers = summary && summary.answers.length ? '<ul>' + summary.answers.map(a => '<li>' + escapeHtml(a.name) + ' = ' + escapeHtml(a.value) + '</li>').join('') + '</ul>' : '';
  const goal = summary && summary.goal ? '<p class="goal">' + escapeHtml(summary.goal.label) + ': <b>' + escapeHtml(summary.goal.value) + '</b></p>' : '';
  const notes = summary && summary.notes.length ? '<ul class="notes">' + summary.notes.map(n => '<li>' + escapeHtml(n) + '</li>').join('') + '</ul>' : '';
  const verdict = summary ? '<h2>Verdict</h2><p class="head">' + escapeHtml(summary.head) + (summary.trust ? ' (' + escapeHtml(summary.trust) + ')' : '') + '</p>' + goal + answers + notes : '';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + escapeHtml(title) + '</title><style>body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#000;background:#fff}h1{font-size:20px}h2{font-size:16px;margin-top:24px}table{border-collapse:collapse;width:100%;font-family:ui-monospace,Consolas,monospace}td{border-bottom:1px solid #bbb;padding:2px 8px;vertical-align:top;white-space:pre-wrap}td.n{color:#555;width:2.5em;text-align:right}td.r{text-align:right;white-space:nowrap}.head{font-weight:700}@media print{body{margin:0}}</style></head><body><h1>' + escapeHtml(title) + '</h1><table>' + rows + '</table>' + verdict + '</body></html>';
}

const PAGE_PRINT = '#pcPrint{display:none}@media print{html,body{height:auto!important;overflow:visible!important;margin:0!important;padding:0!important;background:#fff!important}body::before,body::after{display:none!important}body>*:not(#pcPrint){display:none!important}#pcPrint{display:block!important}}';

export function printView(document, html) {
  const Parser = document.defaultView.DOMParser;
  const page = new Parser().parseFromString(html, 'text/html');
  const host = document.createElement('div');
  host.id = 'pcPrint';
  const style = document.createElement('style');
  style.textContent = PAGE_PRINT;
  const shadow = host.attachShadow({ mode: 'open' });
  const inner = document.createElement('style');
  inner.textContent = page.querySelector('style').textContent.replace(/\bbody\{/g, ':host{');
  shadow.append(inner, ...page.body.childNodes);
  host.append(style);
  document.body.append(host);
  return host;
}

export function downloadFile(document, { name, type, text }, urlApi = URL) {
  const url = urlApi.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => urlApi.revokeObjectURL(url), 0);
  return url;
}
