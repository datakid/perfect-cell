import { start, normalize, keep, sub, part, lit } from './phrases.js';
import { lex } from './lexer.js';

const RELOP = /(<=|>=|=<|=>|==|=|<|>)/;

function names(src, a, b) {
  const out = [];
  const re = /[^\s,]+/g;
  const text = src.text.slice(a, b);
  let m;
  while ((m = re.exec(text))) {
    if (m[0].toLowerCase() === 'and') continue;
    out.push({ name: m[0].toLowerCase(), from: src.from[a + m.index], to: src.to[a + m.index + m[0].length - 1] });
  }
  return out;
}

const lower = list => list.map(n => n.name);
const spans = list => list.map(n => [n.from, n.to]);

export function statement(line) {
  let src = start(line);
  const base = { comment: src.comment, currency: [] };
  let t = src.text;
  if (!t) return { k: 'none', ...base };
  let m = t.match(/^tolerance\s+(\S+)$/i);
  if (m) {
    const at = t.length - m[1].length;
    return { k: 'tol', v: m[1], span: [src.from[at], src.to[t.length - 1]], ...base };
  }
  m = t.match(/^budget\s+(\S+)$/i);
  if (m) {
    const at = t.length - m[1].length;
    return { k: 'budget', v: m[1], span: [src.from[at], src.to[t.length - 1]], ...base };
  }
  src = normalize(src);
  base.currency = src.currency;
  t = src.text;
  let vary = [];
  m = /by|changing|varying|adjusting/i.test(t) ? /^(.*?\S)\s+(?:by varying|by changing|by adjusting|by|changing|varying|adjusting)\s+([a-z_][\w\s,]*)$/id.exec(t) : null;
  if (m) {
    vary = names(src, m.indices[2][0], m.indices[2][1]);
    src = keep(src, 0, m[1].length);
    t = src.text;
  }
  const out = { vary: lower(vary), varySpans: spans(vary), ...base };
  m = /^(?:vary|change|adjust|find|solve for|solve|what is|what are|unknowns?)\s+([a-z_][\w\s,]*?)\s*\??$/id.exec(t);
  if (m) {
    const list = names(src, m.indices[1][0], m.indices[1][1]);
    return { k: 'vary', names: lower(list), spans: spans(list), vary: lower(list), varySpans: spans(list), ...base };
  }
  m = /^(?:integers?|whole)\s+([a-z_][\w\s,]*)$/id.exec(t) || /^([a-z_][\w\s,]*?)\s+(?:is|are)\s+(?:an?\s+)?(?:integers?|whole(?:\s+numbers?)?)$/id.exec(t);
  if (m) {
    const list = names(src, m.indices[1][0], m.indices[1][1]);
    return { k: 'int', names: lower(list), spans: spans(list), ...out };
  }
  if (/between/i.test(src.text)) src = sub(src, /^(.+?)\s+(?:is\s+|are\s+)?between\s+(.+?)\s+and\s+(.+)$/id, g => {
    const x = g.indices, word = (a, b) => [a + g.input.slice(a, b).search(/\S/), b - (g.input.slice(a, b).length - g.input.slice(a, b).trimEnd().length)];
    const [a1, b1] = word(x[1][1], x[2][0]), [a2, b2] = word(x[2][1], x[3][0]);
    return [part(src, x[2][0], x[2][1]), lit(src, ' <= ', a1, b1, true), part(src, x[1][0], x[1][1]), lit(src, ' <= ', a2, b2, true), part(src, x[3][0], x[3][1])];
  });
  src = sub(src, /\b(?:is equal to|equal to|equals|is|are)\b/gi, g => [lit(src, '=', g.index, g.index + g[0].length, true)]);
  t = src.text;
  m = /^(maximi[sz]e|minimi[sz]e)\s+(.+)$/id.exec(t) || /^(max|min)\s+(?!\()(.+)$/id.exec(t);
  if (m) return objective(src, /^ma/i.test(m[1]) ? -1 : 1, m.indices[2][0], t.length, out);
  m = /possible$/i.test(t) ? /^(?:make\s+)?(.+?)\s+as\s+(large|big|high|great|small|low|little)\s+as\s+possible$/id.exec(t) : null;
  if (m) return objective(src, /^(l[ao]|b|h|g)/i.test(m[2]) && !/^(low|little)/i.test(m[2]) ? -1 : 1, m.indices[1][0], m.indices[1][1], out);
  m = /^([a-z_]\w*)\s*(?:=\s*)?\?\s*(.*)$/id.exec(t) || /^([a-z_]\w*)\s*=\s*(.+?)\s*\?$/id.exec(t);
  if (m) {
    const g = m.indices[2];
    return { k: 'ask', name: m[1].toLowerCase(), nameSpan: [src.from[m.indices[1][0]], src.to[m.indices[1][1] - 1]], guess: m[2] === '' ? null : lex(src, g[0], g[1]), ...out };
  }
  return { k: 'rel', tokens: lex(src), ...out };
}

function objective(src, dir, a, b, out) {
  const text = src.text.slice(a, b);
  const q = text.split(RELOP);
  if (q.length === 3 && !/\bif\b[^]*\bthen\b[^]*\belse\b/i.test(text)) return { k: 'obj', dir, expr: lex(src, a, a + q[0].length), rel: lex(src, a, b), label: q[0].trim(), ...out };
  return { k: 'obj', dir, expr: lex(src, a, b), rel: null, label: text.trim(), ...out };
}
