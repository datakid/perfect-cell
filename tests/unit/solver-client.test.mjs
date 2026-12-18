import { test, eq, ok } from '../lib/t.mjs';
import { createSolverClient, SLOW_MS, READY_MS, FALLBACK_NOTE } from '../../src/ui/solver-client.js';
import { handle } from '../../src/engine/protocol.js';
import { build, solve, toJSON } from '../../src/engine/index.js';
import { lineViews, plotData } from '../../src/engine/view.js';

function harness(overrides = {}) {
  let now = 0;
  let nextId = 0;
  let pending = [];
  const timers = {
    setTimeout(f, ms) {
      const id = ++nextId;
      pending.push({ id, at: now + ms, f });
      return id;
    },
    clearTimeout(id) {
      pending = pending.filter(t => t.id !== id);
    },
    now: () => now
  };
  const advance = ms => {
    const end = now + ms;
    for (;;) {
      const due = pending.filter(t => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      pending = pending.filter(t => t.id !== due.id);
      now = due.at;
      due.f();
    }
    now = end;
  };
  const workers = [];
  const make = () => {
    const w = {
      sent: [],
      terminated: false,
      postMessage(m) {
        this.sent.push(m);
      },
      terminate() {
        this.terminated = true;
      },
      say(m) {
        this.onmessage({ data: m });
      },
      crash() {
        this.onerror({});
      }
    };
    workers.push(w);
    return w;
  };
  const log = { results: [], plots: [], progress: [], slow: [], errors: [], notes: [] };
  const client = createSolverClient({
    makeWorker: overrides.makeWorker ?? make,
    fallback: overrides.fallback ?? ((msg, post) => handle(msg, post)),
    timers,
    onResult: r => log.results.push(r),
    onPlot: p => log.plots.push(p),
    onProgress: p => log.progress.push(p),
    onSlow: s => log.slow.push(s),
    onError: e => log.errors.push(e),
    onNote: n => log.notes.push(n)
  });
  return { client, workers, log, advance, timers, pending: () => pending.length };
}

const PRICE = 'price = 12\ncost = 4.50\nunits = 1000 - 60 * price\nprofit = (price - cost) * units\nmaximize profit by changing price';
const resultMessage = (seq, text = PRICE) => {
  const M = build(text);
  const R = solve(M);
  return { type: 'result', seq, json: toJSON(R, text), lines: lineViews(M, R), plot: plotData(M, R, 0) };
};

test('client: a solve creates the worker on first use and posts the request with a new seq', () => {
  const h = harness();
  eq(h.workers.length, 0);
  const seq = h.client.solve(PRICE, 2);
  eq(seq, 1);
  eq(h.workers.length, 1);
  eq(h.workers[0].sent, [{ type: 'solve', seq: 1, text: PRICE, plotVar: 2 }]);
  eq(h.client.solve('x = 1'), 2);
  eq(h.client.seq, 2);
});

test('client: the plot variable defaults to the first unknown', () => {
  const h = harness();
  h.client.solve(PRICE);
  eq(h.workers[0].sent[0].plotVar, 0);
});

test('client: start creates the worker before the first solve and a later solve reuses it', () => {
  const h = harness();
  h.client.start();
  h.client.start();
  eq(h.workers.length, 1);
  h.client.solve(PRICE);
  eq(h.workers.length, 1);
});

test('client: a result for the latest seq is decoded and handed over, and the client is idle again', () => {
  const h = harness();
  const seq = h.client.solve(PRICE);
  eq(h.client.busy, true);
  h.workers[0].say({ type: 'ready' });
  const msg = resultMessage(seq);
  h.workers[0].say(msg);
  eq(h.log.results.length, 1);
  const r = h.log.results[0];
  eq([r.seq, r.result.status, r.lines, r.plot], [seq, 'optimal', msg.lines, msg.plot]);
  eq(h.client.busy, false);
});

test('client: a message whose seq is not the latest is never painted', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.client.solve(PRICE);
  eq(h.client.seq, 2);
  h.workers[1].say(resultMessage(1));
  eq(h.log.results, []);
  h.workers[1].say({ type: 'error', seq: 1, message: 'old' });
  h.workers[1].say({ type: 'plot', seq: 1, plot: null });
  h.workers[1].say({ type: 'progress', seq: 1, work: 5 });
  eq([h.log.errors, h.log.plots, h.log.progress], [[], [], []]);
  h.workers[1].say(resultMessage(2));
  eq(h.log.results.length, 1);
  eq(h.log.results[0].seq, 2);
});

test('client: a terminated worker that still talks cannot paint an old answer', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.client.solve(PRICE);
  h.workers[0].say(resultMessage(1));
  eq(h.log.results, []);
});

test('client: a new solve while busy terminates the old worker and sends the request to a new one', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.client.solve('x + y = 3');
  eq(h.workers.length, 2);
  eq([h.workers[0].terminated, h.workers[1].terminated], [true, false]);
  eq(h.workers[1].sent, [{ type: 'solve', seq: 2, text: 'x + y = 3', plotVar: 0 }]);
});

test('client: a new solve while idle reuses the worker', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.workers[0].say({ type: 'ready' });
  h.workers[0].say(resultMessage(1));
  h.client.solve('x + y = 3');
  eq(h.workers.length, 1);
  eq(h.workers[0].terminated, false);
  eq(h.workers[0].sent.map(m => m.seq), [1, 2]);
});

test('client: the slow signal comes 300 ms after the request, only if it is still running, and only once', () => {
  const h = harness();
  const seq = h.client.solve(PRICE);
  h.workers[0].say({ type: 'ready' });
  h.advance(SLOW_MS - 1);
  eq(h.log.slow, []);
  h.advance(1);
  eq(h.log.slow, [{ seq, since: 0 }]);
  h.advance(5000);
  eq(h.log.slow.length, 1);
  const fast = harness();
  fast.client.solve(PRICE);
  fast.workers[0].say({ type: 'ready' });
  fast.advance(SLOW_MS - 1);
  fast.workers[0].say(resultMessage(1));
  fast.advance(10000);
  eq(fast.log.slow, []);
});

test('client: progress is forwarded only after the slow signal, and not for an old request', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.workers[0].say({ type: 'ready' });
  h.workers[0].say({ type: 'progress', seq: 1, work: 4194304 });
  eq(h.log.progress, []);
  h.advance(SLOW_MS);
  h.workers[0].say({ type: 'progress', seq: 1, work: 8388608 });
  eq(h.log.progress, [{ seq: 1, work: 8388608 }]);
  h.workers[0].say(resultMessage(1));
  h.workers[0].say({ type: 'progress', seq: 1, work: 12582912 });
  eq(h.log.progress.length, 1);
});

test('client: a new solve cancels the slow timer of the old one', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.workers[0].say({ type: 'ready' });
  h.advance(200);
  h.client.solve(PRICE);
  h.workers[1].say({ type: 'ready' });
  h.advance(150);
  eq(h.log.slow, []);
  h.advance(150);
  eq(h.log.slow.length, 1);
  eq(h.log.slow[0].seq, 2);
});

test('client: an error from the worker is reported for the latest seq and ends the wait', () => {
  const h = harness();
  h.client.solve('x = 1 +');
  h.workers[0].say({ type: 'error', seq: 1, message: 'Line 1: bad' });
  eq(h.log.errors, [{ seq: 1, message: 'Line 1: bad' }]);
  eq(h.client.busy, false);
  h.advance(SLOW_MS * 2);
  eq(h.log.slow, []);
});

test('client: a worker that crashes is reported once and replaced on the next solve', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.workers[0].crash();
  eq(h.log.errors, [{ seq: 1, message: 'The solver stopped unexpectedly' }]);
  eq([h.workers[0].terminated, h.client.busy], [true, false]);
  h.client.solve(PRICE);
  eq(h.workers.length, 2);
  eq(h.workers[1].sent.length, 1);
  const idle = harness();
  idle.client.start();
  idle.workers[0].crash();
  eq(idle.log.errors, []);
});

test('client: if the worker cannot be created the session runs on the main thread, with one note', () => {
  const h = harness({ makeWorker: () => { throw new Error('no workers here'); } });
  const seq = h.client.solve(PRICE);
  eq(h.client.mode, 'fallback');
  eq(h.log.notes, [FALLBACK_NOTE]);
  eq(h.log.results, []);
  h.advance(0);
  eq(h.log.results.length, 1);
  eq([h.log.results[0].seq, h.log.results[0].result.status], [seq, 'optimal']);
  h.client.solve('x + y = 3');
  h.advance(0);
  eq([h.log.results.length, h.log.notes.length], [2, 1]);
});

test('client: a worker that never says ready is given 2000 ms, then the request is run on the main thread', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.advance(READY_MS - 1);
  eq([h.client.mode, h.log.notes], ['worker', []]);
  h.advance(1);
  eq([h.client.mode, h.log.notes, h.workers[0].terminated], ['fallback', [FALLBACK_NOTE], true]);
  h.advance(0);
  eq(h.log.results.length, 1);
  eq(h.log.results[0].seq, 1);
});

test('client: a worker that says ready in time keeps the session off the fallback', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.advance(READY_MS - 10);
  h.workers[0].say({ type: 'ready' });
  h.advance(10000);
  eq([h.client.mode, h.log.notes], ['worker', []]);
});

test('client: the ready timeout of a replaced worker does not fire for the new one early, and each new worker gets its own', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.advance(1500);
  h.client.solve(PRICE);
  h.advance(1500);
  eq(h.client.mode, 'worker');
  h.advance(500);
  eq(h.client.mode, 'fallback');
});

test('client: once in fallback, a later fallback trigger changes nothing and the note stays single', () => {
  const h = harness();
  h.client.start();
  h.advance(READY_MS);
  eq(h.log.notes, [FALLBACK_NOTE]);
  h.advance(READY_MS * 3);
  eq(h.log.notes, [FALLBACK_NOTE]);
  eq(h.workers.length, 1);
});

test('client: plot asks for another variable of the last answer, and only once an answer exists', () => {
  const h = harness();
  eq(h.client.plot(1), false);
  h.client.solve(PRICE);
  eq(h.client.plot(1), false);
  h.workers[0].say(resultMessage(1));
  eq(h.client.plot(1), true);
  eq(h.workers[0].sent.at(-1), { type: 'plot', seq: 1, plotVar: 1 });
  h.workers[0].say({ type: 'plot', seq: 1, plot: null });
  h.workers[0].say({ type: 'plot', seq: 0, plot: null });
  eq(h.log.plots, [{ seq: 1, plot: null }]);
  h.client.solve(PRICE);
  eq(h.client.plot(0), false);
});

test('client: plot in fallback goes through the main-thread protocol', () => {
  const h = harness({ makeWorker: () => { throw new Error('no'); } });
  h.client.solve('x + y = 10\nx - y = 2', 0);
  h.advance(0);
  eq(h.client.plot(1), true);
  h.advance(0);
  eq(h.log.plots.length, 1);
  eq(h.log.plots[0].plot.name, 'y');
});

test('client: terminate stops the worker and every pending timer', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.client.terminate();
  eq(h.workers[0].terminated, true);
  h.advance(10000);
  eq([h.log.slow, h.log.notes, h.client.mode], [[], [], 'worker']);
  eq(h.pending(), 0);
});

test('client with the real protocol behind a worker stand-in: the answers and views are what a direct solve gives', () => {
  const h = harness({
    makeWorker() {
      return {
        terminated: false,
        postMessage(m) {
          handle(m, out => this.onmessage({ data: out }));
        },
        terminate() {
          this.terminated = true;
        }
      };
    }
  });
  const seq = h.client.solve(PRICE, 0);
  eq(h.log.results.length, 1);
  const M = build(PRICE);
  const R = solve(M);
  eq(h.log.results[0].lines, lineViews(M, R));
  eq(h.log.results[0].plot, plotData(M, R, 0));
  eq(h.log.results[0].seq, seq);
  ok(Math.abs(h.log.results[0].result.x[0] - R.x[0]) < 1e-12);
  h.client.plot(0);
  eq(h.log.plots.length, 1);
});

test('client: errors from a sheet that does not build come back through the error path', () => {
  const h = harness({
    makeWorker() {
      return {
        postMessage(m) {
          handle(m, out => this.onmessage({ data: out }));
        },
        terminate() {}
      };
    }
  });
  h.client.solve('x = 1 +');
  eq(h.log.errors.length, 1);
  ok(h.log.errors[0].message.startsWith('Line 1: '));
  eq(h.client.busy, false);
});

test('client: cancel drops a result still on its way and leaves the client idle', () => {
  const h = harness();
  const seq = h.client.solve(PRICE);
  h.workers[0].say({ type: 'ready' });
  h.client.cancel();
  eq(h.client.busy, false);
  h.workers[0].say(resultMessage(seq));
  eq(h.log.results, []);
});

test('client: cancel of a running solve ends that worker and the next solve starts a fresh one', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.client.cancel();
  eq(h.workers[0].terminated, true);
  eq(h.client.seq, 2);
  const seq = h.client.solve('x = 1');
  eq(seq, 3);
  eq(h.workers.length, 2);
  eq(h.workers[1].sent, [{ type: 'solve', seq: 3, text: 'x = 1', plotVar: 0 }]);
});

test('client: cancel of an idle client keeps its worker, and nothing can be re-plotted until the next solve', () => {
  const h = harness();
  const seq = h.client.solve(PRICE);
  h.workers[0].say({ type: 'ready' });
  h.workers[0].say(resultMessage(seq));
  eq(h.client.plot(0), true);
  h.client.cancel();
  eq(h.workers[0].terminated, false);
  eq(h.client.plot(0), false);
  const next = h.client.solve(PRICE);
  h.workers[0].say(resultMessage(next));
  eq(h.client.plot(0), true);
});

test('client: cancel stops the slow timer, so no slow notice follows it', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.advance(SLOW_MS - 10);
  h.client.cancel();
  h.advance(SLOW_MS * 3);
  eq(h.log.slow, []);
  eq(h.pending(), 0);
});

test('client: progress after a cancel is dropped', () => {
  const h = harness();
  const seq = h.client.solve(PRICE);
  h.workers[0].say({ type: 'ready' });
  h.advance(SLOW_MS + 1);
  h.workers[0].say({ type: 'progress', seq, work: 4194304 });
  eq(h.log.progress.length, 1);
  h.client.cancel();
  h.workers[0].say({ type: 'progress', seq, work: 8388608 });
  eq(h.log.progress.length, 1);
});

test('client: the slow notice counts from the worker being ready, not from the request', () => {
  const h = harness();
  h.client.solve(PRICE);
  h.advance(READY_MS - 1);
  eq(h.log.slow, []);
  h.workers[0].say({ type: 'ready' });
  h.advance(SLOW_MS - 1);
  eq(h.log.slow, []);
  h.advance(1);
  eq(h.log.slow.length, 1);
});

test('client: a worker that is ready before the request keeps the slow notice at SLOW_MS from the request', () => {
  const h = harness();
  h.client.start();
  h.workers[0].say({ type: 'ready' });
  h.advance(500);
  h.client.solve(PRICE);
  h.advance(SLOW_MS - 1);
  eq(h.log.slow, []);
  h.advance(1);
  eq(h.log.slow.length, 1);
});

test('client: a request that falls back to the main thread still gets the slow notice', () => {
  const h = harness({ fallback: () => {} });
  h.client.solve(PRICE);
  h.advance(READY_MS);
  eq(h.client.mode, 'fallback');
  h.advance(SLOW_MS);
  eq(h.log.slow.length, 1);
});
