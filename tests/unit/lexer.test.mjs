import { test, eq, ok } from '../lib/t.mjs';
import { start, normalize } from '../../src/engine/parse/phrases.js';
import { lex, expandPhrases, tokenText } from '../../src/engine/parse/lexer.js';
import { statement } from '../../src/engine/parse/statements.js';

const toks = line => lex(normalize(start(line)));
const brief = ts => ts.map(t => [t.t, t.v, t.raw, t.from, t.to]);

test('lexer reads numbers, names and operators with original columns', () => {
  eq(brief(toks('x = 4.50 * y2')), [['name', 'x', 'x', 0, 1], ['op', '=', '=', 2, 3], ['num', 4.5, '4.50', 4, 8], ['op', '*', '*', 9, 10], ['name', 'y2', 'y2', 11, 13]]);
  eq(brief(toks('.5e-3x')), [['num', 0.0005, '.5e-3', 0, 5], ['name', 'x', 'x', 5, 6]]);
  eq(brief(toks('2e')), [['num', 2, '2', 0, 1], ['name', 'e', 'e', 1, 2]]);
  eq(brief(toks('a<=b>=c=<d=>e==f')).filter(t => t[0] === 'op').map(t => t[1]), ['<=', '>=', '=<', '=>', '==']);
  eq(brief(toks('a < = b')).filter(t => t[0] === 'op').map(t => t[1]), ['<', '=']);
});

test('a phrase is one token that covers all its words and keeps leading is or are', () => {
  eq(brief(toks('x is at least 3')), [['name', 'x', 'x', 0, 1], ['phrase', '>=', 'is at least', 2, 13], ['num', 3, '3', 14, 15]]);
  eq(brief(toks('x are no more than 7')).map(t => t.slice(0, 3)), [['name', 'x', 'x'], ['phrase', '<=', 'are no more than'], ['num', 7, '7']]);
  eq(brief(toks('x greater than or equal to y'))[1], ['phrase', '>=', 'greater than or equal to', 2, 26]);
  eq(brief(toks('x squared')), [['name', 'x', 'x', 0, 1], ['phrase', '^2', ' squared', 1, 9]]);
  eq(brief(toks('y cubed'))[1].slice(0, 3), ['phrase', '^3', ' cubed']);
  eq(brief(toks('5 percent'))[1].slice(0, 3), ['phrase', '%', ' percent']);
  eq(brief(toks('5% of price'))[1], ['phrase', '% *', '% of', 1, 5]);
  eq(brief(toks('a divided by b'))[1].slice(0, 3), ['phrase', '/', 'divided by']);
  eq(brief(toks('a multiplied by b'))[1].slice(0, 3), ['phrase', '*', 'multiplied by']);
  eq(brief(toks('a PLUS b'))[1].slice(0, 3), ['phrase', '+', 'PLUS']);
});

test('expandPhrases turns phrase tokens into plain tokens with the phrase span', () => {
  const e = expandPhrases(toks('x squared + 5% of y'));
  eq(e.map(t => tokenText(t)), ['x', '^', '2', '+', '5', '%', '*', 'y']);
  eq(e.filter(t => t.phrase).map(t => [t.from, t.to]), [[1, 9], [1, 9], [13, 17], [13, 17]]);
  eq(expandPhrases(toks('a < b')).map(t => t.t), ['name', 'op', 'name']);
});

test('unicode operators keep their original character as raw', () => {
  eq(brief(toks('x ≤ 5')).slice(1, 2), [['op', '<=', '≤', 2, 3]]);
  eq(brief(toks('a × b ÷ c − d')).filter(t => t[0] === 'op').map(t => [t[1], t[2]]), [['*', '×'], ['/', '÷'], ['-', '−']]);
  eq(brief(toks('x ≥ 5'))[1].slice(1, 3), ['>=', '≥']);
});

test('statement keeps the comment span and the currency symbols it removes', () => {
  const s = statement('cost = $5 * 3   # three of them');
  eq(s.comment, { from: 16, to: 31 });
  eq(s.currency, [{ from: 7, to: 8 }]);
  eq(s.tokens.map(tokenText), ['cost', '=', '5', '*', '3']);
  eq(s.tokens[2].from, 8);
  eq(statement('x = 1 // c').comment, { from: 6, to: 10 });
  eq(statement('   ').k, 'none');
  eq(statement('# only a comment').k, 'none');
  eq(statement('# only a comment').comment, { from: 0, to: 16 });
});

test('every token span points back at its own text in the original line', () => {
  for (const line of ['  maximize   profit by changing price  # go', 'x ≤ 5 × (y − 1)', '5% of price squared', 'integer a, b and c', 'a = ? 4.5', 'solve for x ?']) {
    const s = statement(line);
    const all = [...(s.tokens || []), ...(s.expr || []), ...(s.rel || []), ...(s.guess || [])];
    for (const t of all) {
      ok(t.from < t.to && t.to <= line.length, line + ' / ' + t.raw);
      eq(line.slice(t.from, t.to), t.raw, line);
    }
    const sorted = (s.tokens || s.expr || []).map(t => t.from);
    eq(sorted, sorted.slice().sort((p, q) => p - q), line);
  }
});

test('between rewrites to a chain whose operators take the words they replace', () => {
  const s = statement('width is between 2 and 6');
  eq(s.k, 'rel');
  eq(s.tokens.map(tokenText), ['2', '<=', 'width', '<=', '6']);
  eq(s.tokens.map(t => [t.from, t.to]), [[17, 18], [6, 16], [0, 5], [19, 22], [23, 24]]);
});

test('names carry the original columns of each spelling', () => {
  const s = statement('vary Price, Units and cost');
  eq(s.names, ['price', 'units', 'cost']);
  eq(s.spans, [[5, 10], [12, 17], [22, 26]]);
  const t = statement('maximize p by changing  A and b');
  eq(t.vary, ['a', 'b']);
  eq(t.varySpans, [[24, 25], [30, 31]]);
});

test('a name that spans a removed currency symbol keeps its original raw text and rewritten text', () => {
  const s = statement('pri$ce = 3');
  eq(s.tokens.map(t => [t.t, t.v, t.text, t.raw]), [['name', 'price', 'price', 'pri$ce'], ['op', '=', '=', '='], ['num', 3, '3', '3']]);
  eq(s.currency, [{ from: 3, to: 4 }]);
  eq(s.tokens[0].to - s.tokens[0].from, 6);
});

test('leading and inner whitespace, tabs included, never shift a span', () => {
  eq(statement('   x = 1').tokens.map(t => [t.from, t.to]), [[3, 4], [5, 6], [7, 8]]);
  eq(statement('\t x\t=\t1').tokens.map(t => [t.from, t.to, t.raw]), [[2, 3, 'x'], [4, 5, '='], [6, 7, '1']]);
  eq(statement('  maximize  profit').expr.map(t => [t.from, t.to]), [[12, 18]]);
  eq(statement('  x is at least 3 # c').tokens.map(t => [t.from, t.to]), [[2, 3], [4, 15], [16, 17]]);
});

test('and separates names in any letter case', () => {
  eq(statement('vary x AND y').names, ['x', 'y']);
  eq(statement('FIND A And B').names, ['a', 'b']);
  eq(statement('maximize p by changing a AND b').vary, ['a', 'b']);
  eq(statement('vary brand, android').names, ['brand', 'android']);
});
