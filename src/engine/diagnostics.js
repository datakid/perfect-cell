const CATALOGUE = {
  E_UNEXPECTED_TOKEN: ['error', a => 'Unexpected “' + a.tok + '”'],
  E_UNFINISHED: ['error', () => 'Line ends too early'],
  E_MISSING_PAREN: ['error', () => 'Missing )'],
  E_EXTRA_PAREN: ['error', () => 'Unmatched )'],
  E_FUNCTION_ARITY: ['error', a => a.fn + ' takes ' + a.n + ' argument(s)'],
  E_JOIN_WORDS: ['error', a => 'Join words with _: ' + a.a + '_' + a.b],
  E_BAD_NUMBER: ['error', a => 'Not a number: ' + a.tok],
  E_UNKNOWN_CHAR: ['error', a => 'Unexpected character “' + a.c + '”'],
  E_EMPTY_SIDE: ['error', a => 'Missing value ' + a.side + ' ' + a.op],
  E_GUESS_NOT_NUMBER: ['error', () => 'Starting guess must be a number'],
  E_TOLERANCE_RANGE: ['error', () => 'Tolerance must be a number from 1e-12 to 1e-3'],
  E_TOLERANCE_TWICE: ['error', a => 'Tolerance already set on line ' + a.n]
};

export function diag(code, line, from, to, args = {}, fix = null) {
  const entry = CATALOGUE[code];
  if (!entry) throw new Error('unknown diagnostic code ' + code);
  return { code, severity: entry[0], line, from, to, message: entry[1](args), fix };
}

export function errorRow(d) {
  return { k: 'err', err: d.message, diag: d };
}
