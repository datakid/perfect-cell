export const FN = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10, exp: Math.exp, min: Math.min, max: Math.max, round: Math.round, floor: Math.floor, ceil: Math.ceil, sign: Math.sign };
export const CONST = { pi: Math.PI, e: Math.E };
export const IDENT = /^[A-Za-z_]\w*$/;
export const RELRE = /(<=|>=|=<|=>|==|=|<|>)/;
export const NAMES = s => s.toLowerCase().split(/[\s,]+|\band\b/).filter(Boolean);
export const BUDGET = { start: 4e6, whole: 1.5e6, tree: 1.5e7, exact: 1.2e9 };
export const EXP = v => (+v.toPrecision(3)).toExponential().replace('-', '−');
