import { residual } from './audit/residual.js';

export const ENGINE_VERSION = '2.0.0';

export function makeResult(M, R, status, x, E, ms) {
  return {
    v: 2,
    status,
    trust: null,
    certificate: null,
    x: Array.from(x),
    xq: null,
    E: Array.from(E),
    f: M.obj ? M.obj.f(E) : null,
    fq: null,
    attained: true,
    resid: residual(M, x),
    ranges: R.ranges || null,
    unique: R.unique === undefined ? null : R.unique,
    alts: R.alts.map(a => ({ x: Array.from(a.x) })),
    roots: null,
    gap: null,
    sensitivity: null,
    conflict: null,
    diagnostics: M.diagnostics,
    notes: R.notes,
    method: R.method === undefined ? '' : R.method,
    work: R.work,
    nodes: R.nodes,
    runs: R.runs,
    ms,
    proof: R.proof || null
  };
}

const encode = (key, v) => {
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return { $n: 'NaN' };
    if (v === Infinity) return { $n: 'Infinity' };
    if (v === -Infinity) return { $n: '-Infinity' };
    return Object.is(v, -0) ? 0 : v;
  }
  if (ArrayBuffer.isView(v)) return Array.from(v);
  return v;
};

const decode = (key, v) => {
  if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.$n === 'string' && Object.keys(v).length === 1) return v.$n === 'NaN' ? NaN : v.$n === 'Infinity' ? Infinity : -Infinity;
  return v;
};

export function toJSON(result, sheet = '') {
  return JSON.stringify({ format: 'perfect-cell', v: 2, engine: ENGINE_VERSION, sheet, result }, encode);
}

export function fromJSON(text) {
  const doc = JSON.parse(text, decode);
  if (!doc || doc.format !== 'perfect-cell' || doc.v !== 2) throw new Error('not a perfect-cell result');
  return doc.result;
}
