import { test, eq, ok } from '../lib/t.mjs';
import { build, solve, toJSON } from '../../src/engine/index.js';
import { meterWork } from '../../src/engine/progress.js';
import { handle } from '../../src/engine/protocol.js';
import { PROGRESS_STEP } from '../../src/engine/budget.js';

const ROS = 'minimize ' + Array.from({ length: 29 }, (_, i) => '(1 - v' + i + ')^2 + 100*(v' + (i + 1) + ' - v' + i + '^2)^2').join(' + ');
const withoutMs = (R, text) => {
  const doc = JSON.parse(toJSON(R, text));
  delete doc.result.ms;
  return doc;
};

test('meterWork: assignments to work count as charges and report each multiple of the step once', () => {
  const R = { work: 0 };
  const seen = [];
  meterWork(R, w => seen.push(w));
  R.work += 100;
  eq(seen, []);
  R.work += PROGRESS_STEP;
  eq(seen, [PROGRESS_STEP + 100]);
  R.work += 10;
  eq(seen.length, 1);
  R.work += PROGRESS_STEP * 2;
  eq(seen.length, 2);
  eq(R.work, 100 + PROGRESS_STEP * 3 + 10);
});

test('meterWork: work can be reset and set to a non-finite value without a throw, and stays a plain enumerable number', () => {
  const R = { work: 5 };
  meterWork(R, () => {});
  R.work = 0;
  eq(R.work, 0);
  R.work = NaN;
  ok(Number.isNaN(R.work));
  R.work = 7;
  eq(R.work, 7);
  eq(Object.keys(R), ['work']);
  eq(JSON.parse(JSON.stringify(R)), { work: 7 });
});

test('solve reports progress once per 2^22 units of work, in increasing order, and the answer is the one it gives without a listener', () => {
  const M = build(ROS);
  const seen = [];
  const watched = solve(M, { onProgress: w => seen.push(w) });
  const plain = solve(M);
  eq(withoutMs(watched, ROS), withoutMs(plain, ROS));
  ok(watched.work > PROGRESS_STEP, 'work ' + watched.work);
  eq(seen.length, Math.floor(watched.work / PROGRESS_STEP));
  for (const [i, w] of seen.entries()) {
    ok(w >= (i + 1) * PROGRESS_STEP, 'report ' + i + ' at ' + w);
    ok(i === 0 || w > seen[i - 1]);
    ok(w <= watched.work);
  }
});

test('a small sheet reports no progress', () => {
  const seen = [];
  const R = solve(build('x + y = 10\nx - y = 2'), { onProgress: w => seen.push(w) });
  eq(seen, []);
  eq(R.status, 'solved');
});

test('the protocol forwards the real engine progress with the seq of the request, before the result', () => {
  const out = [];
  handle({ type: 'solve', seq: 9, text: ROS, plotVar: 0 }, m => out.push(m));
  const types = out.map(m => m.type);
  ok(types.length >= 2 && types[types.length - 1] === 'result' && types.slice(0, -1).every(t => t === 'progress'), types.join());
  ok(out.every(m => m.seq === 9));
  ok(out[0].work >= PROGRESS_STEP);
});
