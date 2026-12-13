import { ParseError } from './parser.js';

const CODES = { '=': 0, '==': 0, '<': 1, '<=': 2, '=<': 2, '>': 3, '>=': 4, '=>': 4 };

const isOp = (t, v) => !!t && t.t === 'op' && t.v === v;
const isWord = (t, w) => !!t && t.t === 'name' && t.text.toLowerCase() === w;
const opens = t => isOp(t, '(') || isOp(t, '[');
const closes = t => isOp(t, ')') || isOp(t, ']');
const starts = (tokens, i) => isWord(tokens[i], 'if') && !isOp(tokens[i + 1], '(');

export function wrapConditions(tokens) {
  const at = tokens.findIndex((t, i) => starts(tokens, i));
  if (at < 0) return tokens;
  const first = tokens[at];
  let depth = 0;
  let thenAt = -1;
  let elseAt = -1;
  let nested = 0;
  let end = tokens.length;
  for (let i = at + 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (opens(t)) depth++;
    else if (closes(t)) {
      depth--;
      if (depth < 0) {
        end = i;
        break;
      }
    } else if (depth === 0 && isOp(t, ',')) {
      end = i;
      break;
    } else if (depth === 0 && thenAt < 0 && isWord(t, 'then')) thenAt = i;
    else if (depth === 0 && thenAt >= 0 && starts(tokens, i)) nested++;
    else if (depth === 0 && thenAt >= 0 && isWord(t, 'else')) {
      if (nested > 0) nested--;
      else if (elseAt < 0) elseAt = i;
    }
  }
  const last = tokens[Math.max(at, end - 1)];
  const bad = () => new ParseError('E_IF_CONDITION', [first.from, last.to]);
  if (thenAt < 0 || elseAt < 0 || elseAt === end - 1) throw bad();
  const cond = tokens.slice(at + 1, thenAt);
  const marks = [];
  let level = 0;
  cond.forEach((t, i) => {
    if (opens(t)) level++;
    else if (closes(t)) level--;
    else if (level === 0 && t.t === 'op' && Object.prototype.hasOwnProperty.call(CODES, t.v)) marks.push(i);
  });
  if (marks.length !== 1 || marks[0] === 0 || marks[0] === cond.length - 1) throw bad();
  const make = (t, v) => ({ t, v, text: String(v), raw: String(v), from: first.from, to: last.to });
  const part = list => wrapConditions(list);
  const call = [
    make('name', 'if$'),
    make('op', '('),
    make('num', CODES[cond[marks[0]].v]),
    make('op', ','),
    ...part(cond.slice(0, marks[0])),
    make('op', ','),
    ...part(cond.slice(marks[0] + 1)),
    make('op', ','),
    ...part(tokens.slice(thenAt + 1, elseAt)),
    make('op', ','),
    ...part(tokens.slice(elseAt + 1, end)),
    make('op', ')'),
  ];
  return [...tokens.slice(0, at), ...call, ...wrapConditions(tokens.slice(end))];
}
