import { test, eq, ok } from '../lib/t.mjs';
import vm from 'node:vm';
import { bundle } from '../../tools/build.mjs';
import { build, solve, toJSON, fromJSON } from '../../src/engine/index.js';
import { lineViews, plotData } from '../../src/engine/view.js';
import { makeWorker } from '../../src/ui/worker-factory.js';

const ROOT = new URL('../..', import.meta.url).pathname;
const PRICE = 'price = 12\ncost = 4.50\nunits = 1000 - 60 * price\nprofit = (price - cost) * units\nmaximize profit by changing price';

function runAsWorker(script) {
  const posted = [];
  const context = vm.createContext({ performance });
  context.self = context;
  context.postMessage = m => posted.push(JSON.parse(JSON.stringify(m)));
  new vm.Script(script).runInContext(context);
  return { posted, context };
}

const withoutMs = json => {
  const doc = JSON.parse(json);
  delete doc.result.ms;
  return doc;
};

test('the embedded program, run where there is no document, announces itself and answers a solve like the engine does', () => {
  const { script } = bundle(ROOT);
  const { posted, context } = runAsWorker(script);
  eq(posted, [{ type: 'ready' }]);
  ok(typeof context.onmessage === 'function');
  context.onmessage({ data: { type: 'solve', seq: 4, text: PRICE, plotVar: 0 } });
  const m = posted[1];
  eq([m.type, m.seq], ['result', 4]);
  const M = build(PRICE);
  const R = solve(M);
  eq(withoutMs(m.json), withoutMs(toJSON(R, PRICE)));
  eq(m.lines, JSON.parse(JSON.stringify(lineViews(M, R))));
  eq(m.plot, JSON.parse(JSON.stringify(plotData(M, R, 0))));
  eq(fromJSON(m.json).status, 'optimal');
});

test('the embedded program answers a re-plot of the sheet it just solved and reports a sheet that does not build', () => {
  const { script } = bundle(ROOT);
  const { posted, context } = runAsWorker(script);
  context.onmessage({ data: { type: 'solve', seq: 1, text: 'a + b = 10\na * b = 21', plotVar: 0 } });
  context.onmessage({ data: { type: 'plot', seq: 1, plotVar: 1 } });
  eq(posted[2].type, 'plot');
  eq(posted[2].plot.var, 1);
  context.onmessage({ data: { type: 'solve', seq: 2, text: 'x + = 3', plotVar: 0 } });
  eq(posted[3].type, 'error');
});

test('the page part of the bundle never runs in a worker, and the worker part never runs in a page', () => {
  const { script } = bundle(ROOT);
  const worker = runAsWorker(script);
  ok(!('PerfectCell' in worker.context));
  const calls = [];
  const element = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : element()), apply: () => element(), set: () => true });
  const context = vm.createContext({
    performance,
    document: { currentScript: { textContent: script }, getElementById: () => element(), createElement: () => element(), documentElement: element(), body: element(), activeElement: null, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null },
    window: { addEventListener() {}, location: { hash: '', href: 'file:///x', pathname: '/x', search: '', protocol: 'file:' } },
    Path2D: class {},
    MutationObserver: class { observe() {} },
    URLSearchParams,
    requestAnimationFrame: () => 0,
    getComputedStyle: () => element(),
    navigator: {},
    matchMedia: () => ({ addEventListener() {} }),
    localStorage: { getItem: () => null, setItem() {} },
    Worker: class { constructor() { calls.push('worker'); } postMessage() {} },
    Blob: class { constructor(parts) { calls.push(parts[0].length); } },
    URL: { createObjectURL: () => 'blob:test' },
    setTimeout: () => 0,
    clearTimeout() {},
    postMessage: () => calls.push('page posted')
  });
  context.self = context;
  new vm.Script(script).runInContext(context);
  ok(context.onmessage === undefined, 'the worker part ran in a page');
  ok(!calls.includes('page posted'));
  eq(calls, [script.length, 'worker']);
});

test('the factory starts the embedded program from a blob, once, and the source file as a module otherwise', () => {
  const made = [];
  const blobs = [];
  const real = { Worker: globalThis.Worker, Blob: globalThis.Blob, URL: globalThis.URL.createObjectURL, source: globalThis.PERFECT_CELL_SOURCE };
  globalThis.Worker = class { constructor(url, options) { made.push([url, options]); } };
  globalThis.Blob = class { constructor(parts, options) { blobs.push([parts, options]); } };
  globalThis.URL.createObjectURL = () => 'blob:one';
  try {
    delete globalThis.PERFECT_CELL_SOURCE;
    makeWorker();
    eq(made, [['src/worker.js', { type: 'module' }]]);
    eq(blobs, []);
    globalThis.PERFECT_CELL_SOURCE = 'program text';
    makeWorker();
    makeWorker();
    eq(made.slice(1), [['blob:one', undefined], ['blob:one', undefined]]);
    eq(blobs, [[['program text'], { type: 'text/javascript' }]]);
  } finally {
    globalThis.Worker = real.Worker;
    globalThis.Blob = real.Blob;
    globalThis.URL.createObjectURL = real.URL;
    if (real.source === undefined) delete globalThis.PERFECT_CELL_SOURCE;
    else globalThis.PERFECT_CELL_SOURCE = real.source;
  }
});
