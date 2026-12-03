const NUM = /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy;
const IDENT = /[A-Za-z_]\w*/y;
const PAIRS = new Set(['<=', '>=', '=<', '=>', '==']);

export function lex(src, a = 0, b = src.text.length) {
  const text = src.text.slice(0, b);
  const { from, to, group, line } = src;
  const out = [];
  const push = (t, v, i, end) => out.push({ t, v, text: text.slice(i, end), raw: line.slice(from[i], to[end - 1]), from: from[i], to: to[end - 1] });
  let i = a;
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
      push(type, type === 'num' ? +text.slice(i, end) : text.slice(i, end), i, end);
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
