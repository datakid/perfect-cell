import { FN } from './constants.js';

const CATALOGUE = {
  E_UNEXPECTED_TOKEN: ['error', a => 'Unexpected “' + a.tok + '”', 'It cannot tell which symbol you meant.'],
  E_UNFINISHED: ['error', () => 'Line ends too early', 'It cannot know what should come next.'],
  E_MISSING_PAREN: ['error', () => 'Missing )'],
  E_EXTRA_PAREN: ['error', () => 'Unmatched )'],
  E_UNKNOWN_FUNCTION: ['error', a => 'Unknown function ' + a.name, 'No function name is close to this one.'],
  E_FUNCTION_ARITY: ['error', a => a.fn + ' takes ' + a.n + ' argument(s)', 'It cannot know which argument you meant to add or drop.'],
  E_JOIN_WORDS: ['error', a => 'Join words with _: ' + a.a + '_' + a.b],
  E_RESERVED_WORD: ['error', a => '“' + a.w + '” is a keyword'],
  E_IMPOSSIBLE_DATE: ['error', a => a.tok + ' is not a real date'],
  E_BAD_NUMBER: ['error', a => 'Not a number: ' + a.tok, 'It cannot know which number you meant.'],
  E_UNKNOWN_CHAR: ['error', a => 'Unexpected character “' + a.c + '”'],
  E_EMPTY_SIDE: ['error', a => 'Missing value ' + a.side + ' ' + a.op, 'It cannot know the missing value.'],
  E_GUESS_NOT_NUMBER: ['error', () => 'Starting guess must be a number', 'A starting guess has to be a number you choose.'],
  E_SET_VALUES: ['error', () => 'A set looks like x in {1, 2, 5}: up to 100 plain numbers', 'It cannot know which values the set should hold.'],
  E_IF_CONDITION: ['error', () => 'if needs one comparison: if a > b then … else …', 'It cannot know which comparison you meant.'],
  E_LIST_LENGTH: ['error', a => 'The lists have different lengths: ' + a.a + ' and ' + a.b, 'It cannot know which list to cut or extend.'],
  E_LIST_DIVIDE: ['error', () => 'A list cannot be divided by zero', 'It cannot know which divisor you meant.'],
  E_LIST_EMPTY: ['error', () => 'A list needs at least one value', 'It cannot know which values the list should hold.'],
  E_LIST_USE: ['error', a => a.name + ' is a list; use sum, avg, min, max or count', 'Sum, avg, min, max and count mean different things, so you choose.'],
  E_RANGE_BAD: ['error', () => 'A range needs whole numbers, first to last, at most 10000 long', 'It cannot know the range you meant.'],
  E_TOLERANCE_RANGE: ['error', () => 'Tolerance must be a number from 1e-12 to 1e-3'],
  E_TOLERANCE_TWICE: ['error', a => 'Tolerance already set on line ' + a.n],
  W_NAME_USED_ONCE: ['warning', a => a.name + ' appears only once', 'No other name is close to this one.'],
  W_REDEFINED_AS_RULE: ['warning', a => a.name + ' already has a value on line ' + a.n + '; this line is a rule', 'Renaming the name here or deleting the first value both change the meaning, so you choose.'],
  W_GOAL_SUPERSEDED: ['warning', a => 'Replaced by the goal on line ' + a.n],
  W_CURRENCY_IGNORED: ['warning', () => 'Currency symbol ignored until units are on'],
  I_STRICT_INTEGER: ['info', a => 'Strict < and > on whole numbers are tightened: “' + a.rule + '” is read as “' + a.reading + '”.'],
  I_STRICT_AS_NONSTRICT: ['info', () => 'Strict < and > are treated as ≤ and ≥.'],
  I_AUTO_FREE: ['info', a => 'Nothing marked free. Moved ' + a.name + ', the only input involved.'],
  I_CYCLE_AS_EQUATION: ['info', () => 'Circular definition solved as an equation.']
};

export function diag(code, line, from, to, args = {}, fix = null) {
  const entry = CATALOGUE[code];
  if (!entry) throw new Error('unknown diagnostic code ' + code);
  return { code, severity: entry[0], line, from, to, message: entry[1](args), fix, ...(!fix && entry[2] ? { why: entry[2] } : {}) };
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

export function codes() {
  return Object.keys(CATALOGUE).filter(c => /^[EW]_/.test(c));
}
