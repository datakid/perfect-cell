export const fmt = v => !isFinite(v) ? (v !== v ? 'undefined' : v > 0 ? '∞' : '−∞') : Math.abs(v) < 1e-9 ? '0' : Math.abs(v) >= 1e12 || Math.abs(v) < 1e-5 ? v.toExponential(4).replace('e+', 'e').replace(/-/g, '−') : (+v.toPrecision(7)).toLocaleString('en-US', { maximumFractionDigits: 7 }).replace('-', '−');

export const dayText = days => (Math.abs(days) < 2.9e6 ? new Date(Math.floor(days) * 86400000).toISOString().slice(0, 10) : fmt(days));

export function markHtml(html, marks) {
  if (!marks.length) return html;
  let out = '', col = 0, open = null, i = 0;
  const shut = () => {
    if (open) {
      out += '</span>';
      open = null;
    }
  };
  while (i < html.length) {
    if (html[i] === '<') {
      const j = html.indexOf('>', i) + 1;
      shut();
      out += html.slice(i, j);
      i = j;
      continue;
    }
    const j = html[i] === '&' ? html.indexOf(';', i) + 1 : i + 1;
    const m = marks.find(x => col >= x.from && col < x.to) || null;
    if (m !== open) {
      shut();
      if (m) {
        out += '<span class="' + m.cls + '">';
        open = m;
      }
    }
    out += html.slice(i, j);
    col++;
    i = j;
  }
  shut();
  return out;
}
