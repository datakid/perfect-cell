import { FN } from './constants.js';

const CATALOGUE = {
  E_UNEXPECTED_TOKEN: ['error', a => 'Unexpected “' + a.tok + '”'],
  E_UNFINISHED: ['error', () => 'Line ends too early'],
  E_MISSING_PAREN: ['error', () => 'Missing )'],
  E_EXTRA_PAREN: ['error', a => (a && a.empty ? 'Unexpected “)”: nothing between the brackets' : 'Unmatched )')],
  E_UNKNOWN_FUNCTION: ['error', a => 'Unknown function ' + a.name],
  E_FUNCTION_ARITY: ['error', a => a.fn + ' takes ' + a.n + ' argument(s)'],
  E_JOIN_WORDS: ['error', a => 'Join words with _: ' + a.a + '_' + a.b],
  E_RESERVED_WORD: ['error', a => '“' + a.w + '” is a keyword'],
  E_BAD_NUMBER: ['error', a => 'Not a number: ' + a.tok],
  E_UNKNOWN_CHAR: ['error', a => 'Unexpected character “' + a.c + '”'],
  E_EMPTY_SIDE: ['error', a => 'Missing value ' + a.side + ' ' + a.op],
  E_GUESS_NOT_NUMBER: ['error', () => 'Starting guess must be a number'],
  E_SET_VALUES: ['error', () => 'A set looks like x in {1, 2, 5}: up to 100 plain numbers'],
  E_IF_CONDITION: ['error', () => 'if needs one comparison: if a > b then … else …'],
  E_LIST_LENGTH: ['error', a => 'The lists have different lengths: ' + a.a + ' and ' + a.b],
  E_LIST_DIVIDE: ['error', () => 'A list cannot be divided by zero'],
  E_LIST_EMPTY: ['error', () => 'A list needs at least one value'],
  E_LIST_USE: ['error', a => a.name + ' is a list; use sum, avg, min, max or count'],
  E_RANGE_BAD: ['error', () => 'A range needs whole numbers, first to last, at most 10000 long'],
  E_TOLERANCE_RANGE: ['error', () => 'Tolerance must be a number from 1e-12 to 1e-3'],
  E_DATE_INVALID: ['error', a => 'Not a calendar date: ' + a.tok],
  E_UNIT_MISMATCH: ['error', a => 'Cannot combine ' + (a.a || 'a plain number') + ' and ' + (a.b || 'a plain number')],
  E_UNIT_UNKNOWN: ['error', a => 'Unknown unit ' + a.u + (a.list ? '. Units that exist: ' + a.list : '')],
  E_UNIT_FUNCTION: ['error', a => a.fn + ' needs a plain number, got ' + a.dim],
  E_UNIT_POWER: ['error', a => 'Cannot raise ' + (a.dim || 'a plain number') + ' to this power'],
  W_UNIT_SHADOWED: ['warning', a => a.u + ' is a name here, not a unit'],
  W_UNIT_SPELLED: ['warning', a => a.u + ' is read as an unknown, not a unit. The unit is written ' + a.unit],
  I_UNIT_READ: ['info', a => a.u + ' read as ' + a.name + '. Write ' + a.num + ' * ' + a.u + ' to use it as a name'],
  E_TOLERANCE_TWICE: ['error', a => 'Tolerance already set on line ' + a.n],
  E_BUDGET_RANGE: ['error', () => 'Budget must be a number from 1e4 to 1e10'],
  E_BUDGET_TWICE: ['error', a => 'Budget already set on line ' + a.n],
  W_NAME_USED_ONCE: ['warning', a => a.name + ' appears only once'],
  W_REDEFINED_AS_RULE: ['warning', a => a.name + ' already has a value on line ' + a.n + '; this line is a rule'],
  W_GOAL_SUPERSEDED: ['warning', a => 'Replaced by the goal on line ' + a.n],
  W_CURRENCY_IGNORED: ['warning', () => 'Currency symbol ignored until units are on'],
  I_STRICT_INTEGER: ['info', a => 'Strict < and > on whole numbers are tightened: “' + a.rule + '” is read as “' + a.reading + '”.'],
  I_STRICT_AS_NONSTRICT: ['info', () => 'Strict < and > are treated as ≤ and ≥.'],
  E_MONEY_METRE: ['error', a => 'For ' + a.num + ' million write ' + a.full + '. For a name write ' + a.num + ' * m'],
  I_DATE_READ: ['info', a => a.text + ' read as a date'],
  I_AUTO_FREE: ['info', a => 'Nothing marked free. Moved ' + a.name + ', the only input involved.'],
  I_CYCLE_AS_EQUATION: ['info', () => 'Circular definition solved as an equation.']
};

export const CODES = Object.keys(CATALOGUE);

export const FIXES = {
  E_UNIT_UNKNOWN: 'Use the nearest unit symbol. No fix when no unit is close.',
  E_UNIT_MISMATCH: 'If the right operand is a single-letter unit after a number, insert * before it.',
  E_UNEXPECTED_TOKEN: 'Delete the token, when the line then reads.',
  E_UNFINISHED: 'Delete a dangling + - * / ^ at the end, when the line then reads. Any other ending needs a value that cannot be guessed.',
  E_MISSING_PAREN: 'Insert ) at the end of the expression.',
  E_EXTRA_PAREN: 'Delete it, when the line then reads.',
  E_UNKNOWN_FUNCTION: 'Use the nearest function name. No fix when no name is close.',
  E_FUNCTION_ARITY: 'Delete the extra arguments. Too few need a value that cannot be guessed.',
  E_JOIN_WORDS: 'Join the two words with _.',
  E_RESERVED_WORD: 'Rename the keyword to word_, when the line then reads.',
  E_BAD_NUMBER: 'Delete a stray e after a number. Other malformed numbers have more than one repair.',
  E_UNKNOWN_CHAR: 'Delete the character.',
  E_DATE_INVALID: 'Write the date as a subtraction with spaces, which keeps the old reading.',
  E_GUESS_NOT_NUMBER: 'Delete the starting guess.',
  E_LIST_USE: 'Wrap the list in sum( ).',
  E_RANGE_BAD: 'Swap reversed whole ends. Any other range needs a choice of size or ends.',
  E_TOLERANCE_RANGE: 'Use the nearest allowed tolerance. No fix when it is not a number.',
  E_TOLERANCE_TWICE: 'Delete the second line.',
  E_BUDGET_RANGE: 'Use the nearest allowed budget. No fix when it is not a number.',
  E_BUDGET_TWICE: 'Delete the second line.',
  W_NAME_USED_ONCE: 'Use the similar sheet name that the warning names. It is only raised when such a name exists.',
  W_GOAL_SUPERSEDED: 'Delete the replaced goal line, when it carries no rule and no by-changing names.',
  W_CURRENCY_IGNORED: 'Delete the currency symbol, which is ignored anyway.'
};

export const NO_FIX = {
  E_MONEY_METRE: 'It can mean millions or a name, and which one is the writer’s choice.',
  W_UNIT_SPELLED: 'The word may be a name the writer meant.',
  E_UNIT_FUNCTION: 'The argument has to lose its unit, and which way to do that is the writer’s choice.',
  E_UNIT_POWER: 'A dimensioned value cannot take this power, so the expression has to change.',
  W_UNIT_SHADOWED: 'Renaming the name or reading it as a unit both change the meaning.',
  E_EMPTY_SIDE: 'The missing value is the writer’s to supply and cannot be guessed.',
  E_SET_VALUES: 'Which numbers the set should hold is the writer’s choice.',
  E_IF_CONDITION: 'Which comparison or which else-value was meant cannot be known.',
  E_LIST_LENGTH: 'Whether to cut one list or to extend the other cannot be known.',
  E_LIST_DIVIDE: 'Dividing by zero is an arithmetic mistake with no single repair.',
  E_LIST_EMPTY: 'The values the list should hold cannot be guessed.',
  W_REDEFINED_AS_RULE: 'The second line is a rule on purpose or a typing slip and both readings are valid, so no change is safe to suggest.'
};

export function diag(code, line, from, to, args = {}, fix = null) {
  const entry = CATALOGUE[code];
  if (!entry) throw new Error('unknown diagnostic code ' + code);
  return { code, severity: entry[0], line, from, to, message: entry[1](args), fix };
}

export function errorRow(d) {
  return { k: 'err', err: d.message, diag: d };
}

export function fix(label, line, from, to, insert) {
  return { label, line, from, to, insert };
}

export function byChanging(name, line, end) {
  return fix('Add by changing ' + name, line, end, end, ' by changing ' + name);
}

export function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

export function nearest(word, candidates) {
  const w = word.toLowerCase();
  const limit = w.length <= 4 ? 1 : 2;
  let best = Infinity, found = [];
  for (const c of new Set(candidates)) {
    const lc = c.toLowerCase();
    if (lc === w) continue;
    const d = distance(w, lc);
    if (d < best) { best = d; found = [c]; }
    else if (d === best) found.push(c);
  }
  return best <= limit && found.length === 1 ? found[0] : null;
}

export function functionNames() {
  return Object.keys(FN).filter(k => !k.includes('$'));
}

export function trailingOperator(line, end) {
  if (end < 1 || !'+-*/^'.includes(line[end - 1])) return null;
  let from = end - 1;
  while (from > 0 && /\s/.test(line[from - 1])) from--;
  return { from, to: end, op: line[end - 1] };
}

export function extraArguments(line, from, to, keep) {
  if (typeof keep !== 'number' || line[to - 1] !== ')') return null;
  const open = line.indexOf('(', from);
  if (open < 0 || open >= to) return null;
  let depth = 0, seen = 0;
  for (let k = open; k < to; k++) {
    const c = line[k];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 1 && ++seen === keep) return [k, to - 1];
  }
  return null;
}

export function withoutGap(line, from) {
  while (from > 0 && /\s/.test(line[from - 1])) from--;
  return from;
}

export function reversedRange(text) {
  const m = /^(\d+)\s*\.\.\s*(\d+)$/.exec(text);
  if (!m) return null;
  const first = Number(m[1]), last = Number(m[2]);
  return first > last && first - last + 1 <= 10000 ? last + '..' + first : null;
}

export function nearestLimit(raw, low, high, lowText, highText) {
  const v = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(v)) return null;
  return v > high ? highText : v < low ? lowText : null;
}

export const UNFIXED_WHY = {
  E_UNIT_UNKNOWN: 'No unit symbol is close to this one.',
  E_UNIT_MISMATCH: 'Either side could be the wrong one.',
  E_UNEXPECTED_TOKEN: 'Deleting the token would not leave a line that reads.',
  E_UNFINISHED: 'It needs a value that cannot be guessed.',
  E_EXTRA_PAREN: 'Deleting it would not leave a line that reads.',
  E_UNKNOWN_FUNCTION: 'No function name is close to this one.',
  E_FUNCTION_ARITY: 'Too few arguments need a value that cannot be guessed.',
  E_RESERVED_WORD: 'Renaming it would not leave a sheet that reads.',
  E_BAD_NUMBER: 'There is more than one way to repair this number.',
  E_UNKNOWN_CHAR: 'Deleting the character would not leave a line that reads.',
  E_RANGE_BAD: 'The range needs a choice of size or ends.',
  E_TOLERANCE_RANGE: 'The value is not a number.',
  E_BUDGET_RANGE: 'The value is not a number.'
};
