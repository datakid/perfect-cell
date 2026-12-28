const PAGE = 65536;
const get = i => [0x20, i];
const put = i => [0x21, i];
const LOAD = [0xfd, 0x00, 0x03, 0x00];
const STORE = [0xfd, 0x0b, 0x03, 0x00];
const SPLAT = [0xfd, 0x14];
const TIMES = [0xfd, 0xf2, 0x01];
const LESS = [0xfd, 0xf1, 0x01];
const ADD = 0x6a;
const WIDTH = 8;
const LANES = [0, 1, 2, 3, 4, 5, 6, 7];
const TARGET = 0;
const STRIDE = 2;
const COUNT = 3;
const FACTOR = 4;
const PAIR = 12;
const END = 20;
const SOURCE = [1, 21, 22, 23, 24, 25, 26, 27];

const size = n => (n < 128 ? [n] : [(n & 127) | 128, n >> 7]);
const section = (id, body) => [id, ...size(body.length), ...body];
const ahead = i => [...get(i), 0x41, 16, ADD, ...put(i)];

function moduleBytes() {
  const body = [
    2, WIDTH, 0x7b, WIDTH, 0x7f,
    ...LANES.flatMap(k => [...get(FACTOR + k), ...SPLAT, ...put(PAIR + k)]),
    ...LANES.slice(1).flatMap(k => [...get(SOURCE[k - 1]), ...get(STRIDE), ADD, ...put(SOURCE[k])]),
    ...get(TARGET), ...get(COUNT), 0x41, 4, 0x74, ADD, ...put(END),
    0x03, 0x40,
    ...get(TARGET),
    ...get(TARGET), ...LOAD,
    ...LANES.flatMap(k => [...get(SOURCE[k]), ...LOAD, ...get(PAIR + k), ...TIMES, ...LESS]),
    ...STORE,
    ...[TARGET, ...SOURCE].flatMap(ahead),
    ...get(TARGET), ...get(END), 0x49, 0x0d, 0,
    0x0b, 0x0b
  ];
  return new Uint8Array([
    0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, [1, 0x60, 4 + WIDTH, 0x7f, 0x7f, 0x7f, 0x7f, ...LANES.map(() => 0x7c), 0]),
    ...section(2, [1, 1, 101, 1, 109, 2, 0, 1]),
    ...section(3, [1, 0]),
    ...section(7, [1, 1, 102, 0, 0]),
    ...section(10, [1, ...size(body.length), ...body])
  ]);
}

let cells = new Float64Array(0);
let stride = 0;
let memory = null;
let fast = null;
let kernel = null;
let bytes = null;

export function plainUpdate(y, x, gap, pairs, a, b, c, d, e, f, g, h) {
  const s = gap / 8;
  const p = (x - y) / 8;
  for (let i = y / 8, end = i + 2 * pairs; i < end; i++) {
    const o = i + p;
    cells[i] = cells[i] - a * cells[o] - b * cells[o + s] - c * cells[o + 2 * s] - d * cells[o + 3 * s] - e * cells[o + 4 * s] - f * cells[o + 5 * s] - g * cells[o + 6 * s] - h * cells[o + 7 * s];
  }
}

export function reserveDense(n, simd = true) {
  stride = (n + 3) & ~1;
  const need = (n + 1) * stride * 8;
  fast = null;
  if (simd && typeof WebAssembly === 'object') {
    if (bytes === null) bytes = moduleBytes();
    if (WebAssembly.validate(bytes)) {
      if (memory === null) memory = new WebAssembly.Memory({ initial: 1 });
      if (memory.buffer.byteLength < need) memory.grow(Math.ceil((need - memory.buffer.byteLength) / PAGE));
      cells = new Float64Array(memory.buffer);
      if (kernel === null) kernel = new WebAssembly.Instance(new WebAssembly.Module(bytes), { e: { m: memory } }).exports.f;
      fast = kernel;
    }
  }
  if (fast === null) cells = new Float64Array(need / 8);
  return { cells, stride, simd: fast !== null };
}

export function factorDense(n) {
  const update = fast === null ? plainUpdate : fast;
  const A = cells;
  const L = stride;
  for (let k = 0; k < n; k += WIDTH) {
    const top = Math.min(k + WIDTH, n);
    for (let i = k; i < top; i++) {
      const o = i * L;
      for (let p = k; p < i; p++) {
        const v = A[p * L + i];
        for (let j = i; j < n; j++) A[o + j] -= v * A[p * L + j];
      }
      const d = A[o + i];
      if (!(d > 0)) return false;
      const r = 1 / Math.sqrt(d);
      for (let j = i; j < n; j++) A[o + j] *= r;
    }
    for (let i = top; i < n; i++) {
      const o = k * L + i;
      update((i * L + i) * 8, o * 8, L * 8, (n - i + 1) >> 1, A[o], A[o + L], A[o + 2 * L], A[o + 3 * L], A[o + 4 * L], A[o + 5 * L], A[o + 6 * L], A[o + 7 * L]);
    }
  }
  return true;
}

export function solveDense(n, b) {
  const A = cells;
  const L = stride;
  for (let i = 0; i < n; i++) {
    const o = i * L;
    const v = b[i] / A[o + i];
    b[i] = v;
    for (let j = i + 1; j < n; j++) b[j] -= v * A[o + j];
  }
  for (let i = n - 1; i >= 0; i--) {
    const o = i * L;
    let v = b[i];
    for (let j = i + 1; j < n; j++) v -= A[o + j] * b[j];
    b[i] = v / A[o + i];
  }
}
