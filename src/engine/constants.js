export function holdsCode(code, a, b) {
  return code === 0 ? a === b : code === 1 ? a < b : code === 2 ? a <= b : code === 3 ? a > b : a >= b;
}

export const FN = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10, exp: Math.exp, min: Math.min, max: Math.max, round: Math.round, floor: Math.floor, ceil: Math.ceil, sign: Math.sign };
FN['if$'] = (code, a, b, yes, no) => (holdsCode(code, a, b) ? yes : no);
export const CONST = { pi: Math.PI, e: Math.E };
export const IDENT = /^[A-Za-z_]\w*$/;
export const RELRE = /(<=|>=|=<|=>|==|=|<|>)/;
export const NAMES = s => s.toLowerCase().split(/[\s,]+|\band\b/).filter(Boolean);
export const BUDGET = { start: 4e6, whole: 1.5e6, tree: 1.5e7, exact: 1.2e9, exactFrom: 10 };
export const EXP = v => (+v.toPrecision(3)).toExponential().replace('-', '−');
