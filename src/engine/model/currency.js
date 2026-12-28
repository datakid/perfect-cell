import { unitConstant } from './unit-scan.js';

const AMOUNT = /^[\d.eE+\-$€£\s]*$/;

function markBeside([from, to], marks, text, paid) {
  if (!AMOUNT.test(text.slice(from, to))) return null;
  const free = marks.filter(c => !paid.has(c) || paid.get(c).at === from);
  const blank = (a, b) => a <= b && !text.slice(a, b).trim();
  return free.find(c => c.from >= from && c.to <= to) || free.find(c => blank(c.to, from)) || free.find(c => blank(to, c.from)) || null;
}

export function applyCurrency(n, marks, text, paid) {
  if (n.t === 'num') {
    if (n.unit || n.date) return n;
    const mark = markBeside(n.s, marks, text, paid);
    if (!mark) return n;
    const raw = text.slice(mark.from, mark.to);
    paid.set(mark, { raw, at: n.s[0] });
    const { display, ...amount } = n;
    const unit = { ...unitConstant({ raw, s: [mark.from, mark.to], line: n.line }), money: true };
    return { t: 'mul', s: n.s, line: n.line, ...(display ? { display } : {}), implicit: true, after: 'num', a: amount, b: unit };
  }
  if (n.t === 'call') return { ...n, args: n.args.map(a => applyCurrency(a, marks, text, paid)) };
  const out = { ...n };
  if (n.a) out.a = applyCurrency(n.a, marks, text, paid);
  if (n.b) out.b = applyCurrency(n.b, marks, text, paid);
  return out;
}
