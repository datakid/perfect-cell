import { test, eq, ok, throws } from '../lib/t.mjs';
import { handle } from '../../src/engine/protocol.js';
import { build, solve, toJSON, fromJSON } from '../../src/engine/index.js';
import { lineViews, plotData } from '../../src/engine/view.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const collect = () => {
  const out = [];
  const post = m => out.push(m);
  return [out, post];
};
const PRICE = '# demo\nprice = 12\ncost = 4.50\nunits = 1000 - 60 * price\nprofit = (price - cost) * units\n\nmaximize profit by changing price';
const withoutMs = json => {
  const doc = JSON.parse(json);
  delete doc.result.ms;
  return doc;
};

test('handle: a solve message posts one result carrying the seq, the codec string, a line view per line and the plot', () => {
  const [out, post] = collect();
  handle({ type: 'solve', seq: 7, text: PRICE, plotVar: 0 }, post);
  eq(out.length, 1);
  const m = out[0];
  eq([m.type, m.seq], ['result', 7]);
  const result = fromJSON(m.json);
  eq(result.status, 'optimal');
  eq(m.lines.length, build(PRICE).out.length);
  eq(m.plot.name, 'price');
  eq(m.plot.points.length, 97);
});

test('handle: the codec string and views equal what a direct solve gives, apart from the time taken', () => {
  const [out, post] = collect();
  handle({ type: 'solve', seq: 1, text: PRICE, plotVar: 0 }, post);
  const M = build(PRICE);
  const R = solve(M);
  eq(withoutMs(out[0].json), withoutMs(toJSON(R, PRICE)));
  eq(out[0].lines, lineViews(M, R));
  eq(out[0].plot, plotData(M, R, 0));
});

test('handle: a sheet with an error posts an error with the line number and no result', () => {
  const [out, post] = collect();
  handle({ type: 'solve', seq: 3, text: 'x = 1 +', plotVar: 0 }, post);
  eq(out.length, 1);
  eq([out[0].type, out[0].seq], ['error', 3]);
  ok(out[0].message.startsWith('Line 1: '));
});

test('handle: a failure inside the solver posts an error and does not throw', () => {
  const [out, post] = collect();
  const deps = { build: () => ({ err: -1 }), solve: () => { throw new RangeError('boom'); } };
  handle({ type: 'solve', seq: 4, text: 'x', plotVar: 0 }, post, deps);
  eq(out, [{ type: 'error', seq: 4, message: 'boom' }]);
  const [out2, post2] = collect();
  handle({ type: 'solve', seq: 5, text: 'x', plotVar: 0 }, post2, { build: () => ({ err: -1 }), solve: () => { throw 'plain'; } });
  eq(out2, [{ type: 'error', seq: 5, message: 'plain' }]);
});

test('handle: in strict mode a failure is reported and then thrown again, so a developer sees the stack', () => {
  const [out, post] = collect();
  const deps = { strict: true, build: () => ({ err: -1 }), solve: () => { throw new RangeError('boom'); } };
  throws(() => handle({ type: 'solve', seq: 6, text: 'x', plotVar: 0 }, post, deps), /boom/);
  eq(out, [{ type: 'error', seq: 6, message: 'boom' }]);
});

test('handle: progress from the solver is forwarded with the seq of the request, before the result', () => {
  const [out, post] = collect();
  const M = build('x + y = 3');
  const deps = { build: () => M, solve: (model, options) => { options.onProgress(4194304); options.onProgress(8388608); return solve(model); } };
  handle({ type: 'solve', seq: 9, text: 'x + y = 3', plotVar: 0 }, post, deps);
  eq(out.map(m => m.type), ['progress', 'progress', 'result']);
  eq(out.slice(0, 2).map(m => [m.seq, m.work]), [[9, 4194304], [9, 8388608]]);
});

test('handle: a plot message re-plots the last solved model for another variable, and only for that seq', () => {
  const [out, post] = collect();
  const text = 'x + y = 10\nx - y = 2\nminimize x*x + y*y';
  handle({ type: 'solve', seq: 11, text, plotVar: 0 }, post);
  handle({ type: 'plot', seq: 11, plotVar: 1 }, post);
  eq([out[1].type, out[1].seq, out[1].plot.name], ['plot', 11, 'y']);
  const M = build(text);
  eq(out[1].plot, plotData(M, solve(M), 1));
  handle({ type: 'plot', seq: 10, plotVar: 0 }, post);
  eq(out[2], { type: 'plot', seq: 10, plot: null });
});

test('handle: the cache holds one model, a newer solve replaces it', () => {
  const [out, post] = collect();
  handle({ type: 'solve', seq: 1, text: 'a + b = 3', plotVar: 0 }, post);
  handle({ type: 'solve', seq: 2, text: 'p + q = 5\np - q = 1', plotVar: 0 }, post);
  handle({ type: 'plot', seq: 1, plotVar: 0 }, post);
  handle({ type: 'plot', seq: 2, plotVar: 1 }, post);
  eq(out[2].plot, null);
  eq(out[3].plot.name, 'q');
});

test('handle: messages of other types are ignored', () => {
  const [out, post] = collect();
  eq(handle({ type: 'ready' }, post), undefined);
  eq(handle({ type: 'nonsense', seq: 1 }, post), undefined);
  eq(out, []);
});

test('handle: the plot variable is clamped to the unknowns and a sheet without unknowns has no plot', () => {
  const [out, post] = collect();
  handle({ type: 'solve', seq: 1, text: 'x + y = 10\nx - y = 2', plotVar: 9 }, post);
  eq(out[0].plot.name, 'y');
  handle({ type: 'solve', seq: 2, text: 'a = 2\nb = a * 3', plotVar: 0 }, post);
  eq([out[1].plot, fromJSON(out[1].json).status], [null, 'calc']);
});

function corpusSheets() {
  const dir = join(ROOT, 'tests', 'corpus');
  const sheets = [];
  for (const file of readdirSync(dir)) {
    if (file === 'known-legacy-failures.json') continue;
    for (const c of JSON.parse(readFileSync(join(dir, file), 'utf8'))) sheets.push(c.sheet);
  }
  return sheets;
}

test('P-worker: for every corpus sheet the protocol output equals the output of a direct solve, apart from the time taken', () => {
  const sheets = corpusSheets();
  ok(sheets.length >= 60, 'sheets ' + sheets.length);
  for (const [i, text] of sheets.entries()) {
    const [out, post] = collect();
    handle({ type: 'solve', seq: i, text, plotVar: 0 }, post);
    const m = out.find(x => x.type === 'result' || x.type === 'error');
    const M = build(text);
    if (M.err >= 0) {
      eq(m.type, 'error', text);
      continue;
    }
    const R = solve(M);
    eq(m.type, 'result', text);
    eq(withoutMs(m.json), withoutMs(toJSON(R, text)), text);
    eq(m.lines, lineViews(M, R), text);
    eq(m.plot, plotData(M, R, 0), text);
  }
});
