import { UNITS, unitEntry } from './units.js';
import { literalUnit, factorOf } from './unit-check.js';

const ROUNDING = new Set(['round', 'floor', 'ceil']);

const wholeExponent = n => (n.t === 'neg' ? wholeExponent(n.a) : n.t === 'num' && Number.isInteger(n.v) && !n.date);

const operand = n => (n.t === 'name' && UNITS.has(n.raw)) || (n.t === 'pow' && operand(n.a) && wholeExponent(n.b));

export const baseName = n => (n.t === 'pow' ? baseName(n.a) : n);

const isUnitExpr = n => {
  if (n.t === 'mul' && n.implicit && !n.callLike && (n.after === 'num' || n.after === 'paren') && operand(n.b)) return true;
  if ((n.t === 'div' || (n.t === 'mul' && !n.implicit)) && isUnitExpr(n.a) && operand(n.b)) return true;
  return false;
};

export function unitPositions(ast) {
  const out = [];
  const visit = n => {
    if (isUnitExpr(n)) out.push({ name: baseName(n.b), lead: n.t === 'mul' && n.implicit ? n.a : null });
    if (n.t === 'call') n.args.forEach(visit);
    else {
      if (n.a) visit(n.a);
      if (n.b) visit(n.b);
    }
  };
  visit(ast);
  return out;
}

export function wordsAfterNumbers(ast) {
  const out = [];
  const visit = n => {
    if (n.t === 'mul' && n.implicit && !n.callLike && n.after === 'num' && n.b.t === 'name') out.push(n.b);
    if (n.t === 'call') n.args.forEach(visit);
    else {
      if (n.a) visit(n.a);
      if (n.b) visit(n.b);
    }
  };
  visit(ast);
  return out;
}

export const unitKey = n => n.line + ':' + n.s[0];

export function unitConstant(n) {
  const e = unitEntry(n.raw);
  return { t: 'num', s: n.s, line: n.line, v: Number(decimalText(e.factor)), text: decimalText(e.factor), unit: e.symbol, unitDim: e.dim };
}

function decimalText(factor) {
  if (!factor.includes('/')) return factor;
  const [a, b] = factor.split('/');
  return String(Number(a) / Number(b));
}

function inShownUnit(call) {
  const symbol = call.args.length && literalUnit(call.args[0]);
  if (!symbol || factorOf(symbol) === 1) return call;
  const at = { s: call.s, line: call.line };
  const one = unitConstant({ ...at, raw: symbol });
  const counted = { ...at, t: 'div', a: call.args[0], b: one };
  const { display, ...plain } = call;
  return { ...at, ...(display ? { display } : {}), t: 'mul', a: { ...plain, args: [counted, ...call.args.slice(1)] }, b: one };
}

export function applyUnits(n, accepted) {
  if (n.t === 'mul' && n.implicit && n.after === 'num' && n.a.t === 'div' && n.a.b.t === 'num' && !n.a.b.date && accepted.has(unitKey(baseName(n.b)))) {
    const num = applyUnits(n.a.b, accepted);
    return { ...n.a, ...(n.display ? { display: n.display } : {}), a: applyUnits(n.a.a, accepted), b: { t: 'mul', s: [n.a.b.s[0], n.b.s[1]], line: n.line, implicit: true, after: 'num', a: num, b: applyUnits(n.b, accepted) } };
  }
  if (n.t === 'name') return accepted.has(unitKey(n)) ? unitConstant(n) : n;
  if (n.t === 'call') {
    const out = { ...n, args: n.args.map(a => applyUnits(a, accepted)) };
    return ROUNDING.has(n.fn) ? inShownUnit(out) : out;
  }
  const out = { ...n };
  if (n.a) out.a = applyUnits(n.a, accepted);
  if (n.b) out.b = applyUnits(n.b, accepted);
  return out;
}
