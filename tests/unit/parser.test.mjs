import { test, eq, ok, throws } from '../lib/t.mjs';
import { lex, expandPhrases } from '../../src/engine/parse/lexer.js';
import { parse, ParseError } from '../../src/engine/parse/parser.js';
import { walk, resolveNames, children, node } from '../../src/engine/parse/ast.js';
import { compileFloat } from '../../src/engine/eval/float.js';

const plain = t => ({ line: t, text: t, from: [...t].map((_, i) => i), to: [...t].map((_, i) => i + 1), group: [...t].map(() => 0) });
const ast = (t, line = 0) => parse(expandPhrases(lex(plain(t))), line);
const shape = n => {
  if (n.t === 'num') return n.v;
  if (n.t === 'name') return n.key;
  if (n.t === 'call') return [n.fn, ...n.args.map(shape)];
  return n.b ? [n.t + (n.implicit ? '*' : ''), shape(n.a), shape(n.b)] : [n.t, shape(n.a)];
};
const fail = t => { try { ast(t); } catch (e) { if (e instanceof ParseError) return e; throw e; } throw new Error('expected a parse error for ' + t); };
const value = (t, vars = {}) => {
  const tree = resolveNames(ast(t), n => (n.key in vars ? { t: 'num', v: vars[n.key], s: n.s } : { t: 'konst', key: n.key, s: n.s }));
  return compileFloat(tree)([]);
};

test('precedence and associativity follow the legacy compiler', () => {
  eq(shape(ast('1 + 2 * 3')), ['add', 1, ['mul', 2, 3]]);
  eq(shape(ast('8 - 3 - 2')), ['sub', ['sub', 8, 3], 2]);
  eq(shape(ast('8 / 4 / 2')), ['div', ['div', 8, 4], 2]);
  eq(shape(ast('2 ^ 3 ^ 2')), ['pow', 2, ['pow', 3, 2]]);
  eq(shape(ast('-x ^ 2')), ['neg', ['pow', 'x', 2]]);
  eq(shape(ast('2 ^ -3')), ['pow', 2, ['neg', 3]]);
  eq(shape(ast('- - 3')), ['neg', ['neg', 3]]);
  eq(shape(ast('+x')), 'x');
  eq(shape(ast('50% ^ 2')), ['pow', ['pct', 50], 2]);
  eq(shape(ast('3%%')), ['pct', ['pct', 3]]);
  eq(shape(ast('a * -b')), ['mul', 'a', ['neg', 'b']]);
  eq(shape(ast('(1 + 2) * 3')), ['mul', ['add', 1, 2], 3]);
});

test('implicit multiplication happens after a number, a bracket or a percent', () => {
  eq(shape(ast('2x')), ['mul*', 2, 'x']);
  eq(shape(ast('2(x + 1)')), ['mul*', 2, ['add', 'x', 1]]);
  eq(shape(ast('(a)(b)')), ['mul*', 'a', 'b']);
  eq(shape(ast('(a) 2')), ['mul*', 'a', 2]);
  eq(shape(ast('5% x')), ['mul*', ['pct', 5], 'x']);
  eq(shape(ast('2 x ^ 2')), ['mul*', 2, ['pow', 'x', 2]]);
  eq(fail('3 x y').code, 'E_JOIN_WORDS');
  eq(shape(ast('2x * 3')), ['mul', ['mul*', 2, 'x'], 3]);
});

test('values come out as the legacy closures give them', () => {
  eq(value('2 ^ 3 ^ 2'), 512);
  eq(value('-2 ^ 2'), -4);
  eq(value('50%'), 0.5);
  eq(value('8 / 2 / 2'), 2);
  eq(value('2(3 + 4)'), 14);
  eq(value('min(4, 2, 9) + max(1, 2)'), 4);
  eq(value('pi * 2'), Math.PI * 2);
  eq(value('e ^ 0'), 1);
  eq(value('x * 3', { x: 5 }), 15);
  eq(value('sqrt(16) + abs(-3) + floor(2.7) + ceil(2.1) + round(2.5) + sign(-9)'), 4 + 3 + 2 + 3 + 3 - 1);
  eq(value('ln(e) + log(1000)'), 4);
});

test('nodes carry spans in the original text and the line index', () => {
  const n = ast('2x + y', 7);
  eq(n.s, [0, 6]);
  eq(n.line, 7);
  eq(n.a.s, [0, 2]);
  eq(n.a.a.s, [0, 1]);
  eq(n.b.s, [5, 6]);
  eq(ast('-x').s, [0, 2]);
  eq(ast('x ^ 2').s, [0, 5]);
  eq(ast('sqrt(x)').s, [0, 7]);
  eq(ast('min(a, b)').args.map(a => a.s), [[4, 5], [7, 8]]);
  eq(ast('5%').s, [0, 2]);
  eq(ast('  x  ').s, [2, 3]);
  const all = [];
  walk(ast('3 + 4 * y'), x => all.push(x.line));
  eq(all, [0, 0, 0, 0, 0]);
});

test('a name followed straight by a bracket is marked as call-like only in that case', () => {
  eq(ast('x(y + 1)').callLike, true);
  eq(ast('x (y + 1)').callLike, undefined);
  eq(ast('2(y + 1)').callLike, undefined);
  eq(ast('(x)(y)').callLike, undefined);
  eq(ast('f(3)').callLike, true);
  eq(ast('sqrt(4)').t, 'call');
  eq(ast('sqrt (4)').t, 'call');
  eq(ast('SQRT(4)').fn, 'sqrt');
});

test('parse errors carry a code, a span and arguments', () => {
  const at = (t, code, s, args) => {
    const e = fail(t);
    eq(e.code, code, t);
    eq(e.s, s, t);
    if (args) eq(e.args, args, t);
  };
  at('x +', 'E_UNFINISHED', [3, 3]);
  at('', 'E_UNFINISHED', [0, 0]);
  at('(1 + 2', 'E_MISSING_PAREN', [6, 6]);
  at('min(1, 2', 'E_MISSING_PAREN', [8, 8]);
  at('1 + 2)', 'E_EXTRA_PAREN', [5, 6]);
  at(')', 'E_EXTRA_PAREN', [0, 1]);
  at('x @ 3', 'E_UNKNOWN_CHAR', [2, 3], { c: '@' });
  at('x ! 3', 'E_UNKNOWN_CHAR', [2, 3], { c: '!' });
  at('* 3', 'E_UNEXPECTED_TOKEN', [0, 1], { tok: '*' });
  at('2 3', 'E_UNEXPECTED_TOKEN', [2, 3], { tok: '3' });
  at('x = 3', 'E_UNEXPECTED_TOKEN', [2, 3], { tok: '=' });
  for (const o of ['<=', '>=', '=<', '=>', '==', '<', '>', '?']) at('x ' + o + ' 3', 'E_UNEXPECTED_TOKEN', [2, 2 + o.length], { tok: o });
  at('a b', 'E_JOIN_WORDS', [0, 3], { a: 'a', b: 'b' });
  at('1.2.3', 'E_BAD_NUMBER', [0, 5], { tok: '1.2.3', why: 'adjacent' });
  at('1e', 'E_BAD_NUMBER', [0, 2], { tok: '1e', why: 'exponent' });
  at('2.5E', 'E_BAD_NUMBER', [0, 4], { tok: '2.5E', why: 'exponent' });
  at('sqrt(1, 2)', 'E_FUNCTION_ARITY', [0, 10], { fn: 'sqrt', n: 1, got: 2 });
  at('abs(1, 2, 3)', 'E_FUNCTION_ARITY', [0, 12], { fn: 'abs', n: 1, got: 3 });
  at('min()', 'E_EXTRA_PAREN', [4, 5]);
});

test('an e after a number is fine when separated, and exponents still read as numbers', () => {
  eq(shape(ast('2 e')), ['mul*', 2, 'e']);
  eq(shape(ast('1e3')), 1000);
  eq(shape(ast('2e-2 e')), ['mul*', 0.02, 'e']);
  eq(shape(ast('2ex')).length, 3);
});

test('min and max accept any positive number of arguments, others exactly one', () => {
  eq(ast('min(1)').args.length, 1);
  eq(ast('max(1, 2, 3, 4)').args.length, 4);
  throws(() => ast('ln(1, 2)'), /E_FUNCTION_ARITY/);
  eq(ast('Min(1, 2)').fn, 'min');
});

test('constructor, toString and similar inherited names are plain names, not functions', () => {
  eq(ast('constructor(3)').t, 'mul');
  eq(ast('toString(3)').callLike, true);
  eq(ast('valueOf').t, 'name');
});

test('resolveNames visits names in source order and leaves other nodes alone', () => {
  const order = [];
  const tree = resolveNames(ast('b + a * min(c, d) - -e%'), n => { order.push(n.key); return { t: 'num', v: 1, s: n.s, line: 0 }; });
  eq(order, ['b', 'a', 'c', 'd', 'e']);
  eq(shape(tree), ['sub', ['add', 1, ['mul', 1, ['min', 1, 1]]], ['neg', ['pct', 1]]].map(x => x));
  eq(children(node('num', [0, 1], 0, { v: 1 })), []);
  eq(children(ast('sqrt(x)')).length, 1);
});

test('compileFloat refuses nodes it cannot evaluate', () => {
  throws(() => compileFloat(ast('x')), /cannot evaluate a name node/);
  eq(compileFloat({ t: 'var', slot: 1 })([5, 6]), 6);
  eq(compileFloat({ t: 'ref', slot: 0 })([5, 6]), 5);
  eq(compileFloat({ t: 'konst', key: 'pi' })([]), Math.PI);
});
