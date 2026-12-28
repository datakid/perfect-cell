const UNICODE = [
  [/[≤⩽]/g, '<='],
  [/[≥⩾]/g, '>='],
  [/[×·]/g, '*'],
  [/÷/g, '/'],
  [/[−–]/g, '-']
];

const CURRENCY = /[$€£]/g;
const CURRENCY_NAME = { $: 'USD', '€': 'EUR', '£': 'GBP' };

const PHRASES = [
  [/\b(?:is |are )?(?:greater than or equal to|at least|no less than|not less than)\b/gi, '>='],
  [/\b(?:is |are )?(?:less than or equal to|at most|no more than|not more than|up to)\b/gi, '<='],
  [/\b(?:is |are )?(?:greater than|more than|above)\b/gi, '>'],
  [/\b(?:is |are )?(?:less than|below|under)\b/gi, '<'],
  [/\bplus\b/gi, '+'],
  [/\bminus\b/gi, '-'],
  [/\b(?:times|multiplied by)\b/gi, '*'],
  [/\bdivided by\b/gi, '/'],
  [/\s*\bsquared\b/gi, '^2'],
  [/\s*\bcubed\b/gi, '^3'],
  [/\s*percent\b/gi, '%'],
  [/%\s*of\b/gi, '% *']
];

const REWRITTEN = /[^\x00-\x7f]|[$%]|than|least|most|up to|above|below|under|plus|minus|times|by|squared|cubed|percent/i;

export const RESERVED = new Set(['is', 'are', 'greater', 'than', 'or', 'equal', 'to', 'at', 'least', 'no', 'less', 'not', 'more', 'most', 'up', 'above', 'below', 'under', 'plus', 'minus', 'times', 'multiplied', 'by', 'divided', 'squared', 'cubed', 'percent', 'of', 'equals', 'between', 'and', 'maximize', 'maximise', 'minimize', 'minimise', 'max', 'min', 'make', 'as', 'large', 'big', 'high', 'great', 'small', 'low', 'little', 'possible', 'changing', 'varying', 'adjusting', 'vary', 'change', 'adjust', 'find', 'solve', 'for', 'what', 'unknown', 'unknowns', 'integer', 'integers', 'whole', 'an', 'number', 'numbers', 'tolerance', 'budget', 'if']);

let nextGroup = 1;

export function start(line) {
  const cut = line.search(/#|\/\//);
  const code = cut < 0 ? line : line.slice(0, cut);
  const lead = code.length - code.trimStart().length;
  const text = code.trim();
  const from = [], to = [], group = [];
  for (let i = 0; i < text.length; i++) {
    from.push(lead + i);
    to.push(lead + i + 1);
    group.push(0);
  }
  return { line, text, from, to, group, comment: cut < 0 ? null : { from: cut, to: line.length }, currency: [] };
}

export function keep(src, a, b) {
  return { ...src, text: src.text.slice(a, b), from: src.from.slice(a, b), to: src.to.slice(a, b), group: src.group.slice(a, b) };
}

export function lit(src, text, a, b, grouped) {
  const id = grouped ? nextGroup++ : 0;
  const from = [], to = [], group = [];
  for (let i = 0; i < text.length; i++) {
    from.push(src.from[a]);
    to.push(src.to[b - 1]);
    group.push(id);
  }
  return { text, from, to, group };
}

export function part(src, a, b) {
  return { text: src.text.slice(a, b), from: src.from.slice(a, b), to: src.to.slice(a, b), group: src.group.slice(a, b) };
}

export function sub(src, re, make) {
  if (src.text.search(re) < 0) return src;
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  const out = { text: '', from: [], to: [], group: [] };
  const push = p => {
    out.text += p.text;
    out.from.push(...p.from);
    out.to.push(...p.to);
    out.group.push(...p.group);
  };
  let last = 0, hit = false, m;
  while ((m = g.exec(src.text))) {
    if (m[0] === '') { g.lastIndex++; continue; }
    hit = true;
    push(part(src, last, m.index));
    for (const p of make(m)) push(p);
    last = m.index + m[0].length;
  }
  if (!hit) return src;
  push(part(src, last, src.text.length));
  return { ...src, ...out };
}

export function normalize(src) {
  if (!REWRITTEN.test(src.text)) return { ...src, currency: [] };
  let s = src;
  for (const [re, to] of UNICODE) s = sub(s, re, m => [lit(s, to, m.index, m.index + m[0].length, false)]);
  const currency = [];
  s = sub(s, CURRENCY, m => {
    if (/\S\s+to\s*$/i.test(s.text.slice(0, m.index)) && /^\s*(?:$|[*/^])/.test(s.text.slice(m.index + 1))) return [lit(s, CURRENCY_NAME[m[0]], m.index, m.index + 1, false)];
    currency.push({ from: s.from[m.index], to: s.to[m.index] });
    return [];
  });
  for (const [re, to] of PHRASES) s = sub(s, re, m => [lit(s, to, m.index, m.index + m[0].length, true)]);
  return { ...s, currency };
}
