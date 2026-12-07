export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const row = (a, op, b) => ({ a, op, b });
const zeros = n => new Array(n).fill(0);

function toolkit(seed) {
  const r = rng(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  return { r, int, pick: list => list[int(0, list.length - 1)] };
}

export function randomSparse(seed, n, m, perRow) {
  const { r, int } = toolkit(seed);
  const point = Array.from({ length: n }, () => int(0, 10));
  const rows = [];
  for (let i = 0; i < m; i++) {
    const a = zeros(n);
    for (let k = 0; k < perRow; k++) a[int(0, n - 1)] = int(-9, 9) || 1;
    const at = a.reduce((s, v, j) => s + v * point[j], 0);
    const op = r() < 0.05 ? '=' : r() < 0.5 ? '<=' : '>=';
    const spare = int(0, 8);
    rows.push(row(a, op, op === '<=' ? at + spare : op === '>=' ? at - spare : at));
  }
  return { n, rows, lo: zeros(n), hi: new Array(n).fill(20), c: Array.from({ length: n }, () => int(-9, 9)) };
}

export function cover(seed, n, m, perRow) {
  const { int } = toolkit(seed);
  const rows = [];
  for (let i = 0; i < m; i++) {
    const a = zeros(n);
    for (let k = 0; k < perRow; k++) a[int(0, n - 1)] = int(1, 4);
    rows.push(row(a, '>=', int(2, 12)));
  }
  return { n, rows, lo: zeros(n), hi: new Array(n).fill(30), c: Array.from({ length: n }, () => int(1, 9)) };
}

export function transport(seed, sources, sinks) {
  const { int } = toolkit(seed);
  const n = sources * sinks;
  const demand = Array.from({ length: sinks }, () => int(5, 20));
  const total = demand.reduce((s, v) => s + v, 0);
  const share = Math.ceil(total / sources) + 5;
  const rows = [];
  for (let s = 0; s < sources; s++) {
    const a = zeros(n);
    for (let t = 0; t < sinks; t++) a[s * sinks + t] = 1;
    rows.push(row(a, '<=', share));
  }
  for (let t = 0; t < sinks; t++) {
    const a = zeros(n);
    for (let s = 0; s < sources; s++) a[s * sinks + t] = 1;
    rows.push(row(a, '>=', demand[t]));
  }
  return { n, rows, lo: zeros(n), hi: new Array(n).fill(INFINITY), c: Array.from({ length: n }, () => int(1, 20)) };
}

const INFINITY = Infinity;

export function planning(seed, periods, products) {
  const { int } = toolkit(seed);
  const n = periods * products * 2;
  const make = (t, p) => t * products + p;
  const stock = (t, p) => periods * products + t * products + p;
  const rows = [];
  for (let t = 0; t < periods; t++) {
    for (let p = 0; p < products; p++) {
      const a = zeros(n);
      a[make(t, p)] = 1;
      a[stock(t, p)] = -1;
      if (t > 0) a[stock(t - 1, p)] = 1;
      rows.push(row(a, '=', int(2, 8)));
    }
    const cap = zeros(n);
    for (let p = 0; p < products; p++) cap[make(t, p)] = int(1, 2);
    rows.push(row(cap, '<=', int(70, 100)));
  }
  const c = zeros(n);
  for (let t = 0; t < periods; t++) {
    for (let p = 0; p < products; p++) {
      c[make(t, p)] = int(3, 9);
      c[stock(t, p)] = int(1, 3);
    }
  }
  return { n, rows, lo: zeros(n), hi: new Array(n).fill(INFINITY), c };
}

export function blend(seed, n, m) {
  const { r, int } = toolkit(seed);
  const point = Array.from({ length: n }, () => int(0, 6));
  const rows = [];
  for (let i = 0; i < m; i++) {
    const a = Array.from({ length: n }, () => (r() < 0.6 ? int(0, 9) : 0));
    const at = a.reduce((s, v, j) => s + v * point[j], 0);
    rows.push(row(a, i % 2 ? '>=' : '<=', i % 2 ? Math.max(0, at - int(0, 6)) : at + int(0, 6)));
  }
  return { n, rows, lo: zeros(n), hi: new Array(n).fill(12), c: Array.from({ length: n }, () => int(-9, 9)) };
}

export function degenerate(seed, n, m) {
  const { r, int } = toolkit(seed);
  const rows = Array.from({ length: m }, () => row(Array.from({ length: n }, () => (r() < 0.25 ? int(-9, 9) : 0)), r() < 0.5 ? '<=' : '>=', 0));
  return { n, rows, lo: zeros(n), hi: new Array(n).fill(20), c: Array.from({ length: n }, () => int(-9, 9)) };
}

export const FAMILIES = { randomSparse, cover, transport, planning, blend, degenerate };
