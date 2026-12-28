const NUM = /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy;
const IDENT = /[A-Za-z_]\w*/y;
const DATE = /(\d{4})-(\d{2})-(\d{2})/y;

function dayNumber(y, m, d) {
  y = +y;
  m = +m;
  d = +d;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const length = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  if (y < 1 || m < 1 || m > 12 || d < 1 || d > length) return null;
  const shifted = m <= 2 ? y - 1 : y;
  const era = Math.floor(shifted / 400);
  const yoe = shifted - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
}

const PAIRS = new Set(['<=', '>=', '=<', '=>', '==', '..']);

export function lex(src, a = 0, b = src.text.length) {
  const text = src.text.slice(0, b);
  const { from, to, group, line } = src;
  const out = [];
  const push = (t, v, i, end) => out.push({ t, v, text: text.slice(i, end), raw: line.slice(from[i], to[end - 1]), from: from[i], to: to[end - 1] });
  let i = a;
  let pending = null;
  while (i < b) {
    if (/\s/.test(text[i])) { i++; continue; }
    const g = group[i];
    if (g !== 0) {
      let j = i;
      while (j < b && group[j] === g) j++;
      const v = text.slice(i, j).trim();
      out.push({ t: 'phrase', v, text: v, raw: line.slice(from[i], to[i]), from: from[i], to: to[i] });
      i = j;
      continue;
    }
    DATE.lastIndex = i;
    const when = text[i] >= '0' && text[i] <= '9' ? DATE.exec(text) : null;
    if (when && !/[\w.]/.test(text[i - 1] ?? '') && !/^(\d|\.\d)/.test(text.slice(i + 10, i + 12))) {
      const days = dayNumber(when[1], when[2], when[3]);
      if (days !== null) {
        push('num', days, i, i + 10);
        out[out.length - 1].date = true;
        i += 10;
        continue;
      }
      if (+when[1] >= 1) pending = { at: i, from: from[i], to: to[i + 9], tok: text.slice(i, i + 10), y: when[1], m: when[2], d: when[3] };
    }
    let end = i;
    NUM.lastIndex = i;
    let m = NUM.exec(text);
    let type = 'num';
    if (!m) {
      IDENT.lastIndex = i;
      m = IDENT.exec(text);
      type = 'name';
    }
    if (m) {
      end = i + m[0].length;
      if (type === 'num' && text[end - 1] === '.' && text[end] === '.') end--;
      push(type, type === 'num' ? +text.slice(i, end) : text.slice(i, end), i, end);
      if (pending && pending.at === i) out[out.length - 1].badDate = pending;
    } else {
      end = i + 1;
      if (i + 1 < b && group[i + 1] === 0 && PAIRS.has(text.slice(i, i + 2))) end = i + 2;
      push('op', text.slice(i, end), i, end);
    }
    i = end;
  }
  return out;
}

export function expandPhrases(tokens) {
  const out = [];
  for (const tok of tokens) {
    if (tok.t !== 'phrase') { out.push(tok); continue; }
    const n = tok.v.length;
    const src = { text: tok.v, from: new Array(n).fill(tok.from), to: new Array(n).fill(tok.to), group: new Array(n).fill(0), line: '' };
    for (const part of lex(src)) out.push({ ...part, raw: tok.raw, phrase: true });
  }
  return out;
}

export function tokenText(tok) {
  return tok.text.replace(/\s+/g, '');
}
