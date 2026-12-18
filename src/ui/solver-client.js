import { fromJSON } from '../engine/result.js';

export const SLOW_MS = 300;
export const READY_MS = 2000;
export const FALLBACK_NOTE = 'N_WORKER_FALLBACK';
export const FALLBACK_TEXT = 'Background solving is unavailable here, so long solves can pause typing.';

const clock = {
  setTimeout: (f, ms) => setTimeout(f, ms),
  clearTimeout: id => clearTimeout(id),
  now: () => Date.now()
};

let embeddedUrl = null;

export function makeWorker() {
  if (typeof PERFECT_CELL_SOURCE === 'string') {
    if (embeddedUrl === null) embeddedUrl = URL.createObjectURL(new Blob([PERFECT_CELL_SOURCE], { type: 'text/javascript' }));
    return new Worker(embeddedUrl);
  }
  return new Worker('src/worker.js', { type: 'module' });
}

export function createSolverClient(options) {
  const { makeWorker, fallback, onResult = () => {}, onPlot = () => {}, onProgress = () => {}, onSlow = () => {}, onError = () => {}, onNote = () => {} } = options;
  const timers = options.timers ?? clock;
  let worker = null;
  let ready = false;
  let fellBack = false;
  let noted = false;
  let latestSeq = 0;
  let busy = false;
  let slow = false;
  let answered = 0;
  let sentAt = 0;
  let slowTimer = null;
  let readyTimer = null;
  let request = null;

  const stopSlow = () => {
    if (slowTimer !== null) timers.clearTimeout(slowTimer);
    slowTimer = null;
  };

  const armSlow = () => {
    stopSlow();
    slowTimer = timers.setTimeout(() => {
      if (busy) {
        slow = true;
        onSlow({ seq: latestSeq, since: sentAt });
      }
    }, SLOW_MS);
  };

  const finish = () => {
    busy = false;
    slow = false;
    stopSlow();
  };

  const receive = msg => {
    if (msg.type === 'ready') {
      ready = true;
      if (readyTimer !== null) timers.clearTimeout(readyTimer);
      readyTimer = null;
      if (busy && !slow) armSlow();
      return;
    }
    if (msg.seq !== latestSeq) return;
    if (msg.type === 'progress') {
      if (slow) onProgress({ seq: msg.seq, work: msg.work });
    } else if (msg.type === 'result') {
      finish();
      answered = msg.seq;
      onResult({ seq: msg.seq, result: fromJSON(msg.json), lines: msg.lines, plot: msg.plot });
    } else if (msg.type === 'plot') onPlot({ seq: msg.seq, plot: msg.plot });
    else if (msg.type === 'error') {
      finish();
      onError({ seq: msg.seq, message: msg.message });
    }
  };

  const viaFallback = msg => timers.setTimeout(() => fallback(msg, receive), 0);

  const retire = () => {
    if (worker !== null) worker.terminate();
    worker = null;
    ready = false;
    if (readyTimer !== null) timers.clearTimeout(readyTimer);
    readyTimer = null;
  };

  const enterFallback = () => {
    if (fellBack) return;
    fellBack = true;
    retire();
    if (!noted) {
      noted = true;
      onNote(FALLBACK_NOTE);
    }
    if (busy) {
      armSlow();
      viaFallback({ type: 'solve', seq: latestSeq, ...request });
    }
  };

  const spawn = () => {
    try {
      worker = makeWorker();
    } catch (e) {
      worker = null;
      enterFallback();
      return;
    }
    ready = false;
    worker.onmessage = event => receive(event.data);
    worker.onerror = () => {
      if (busy) {
        finish();
        onError({ seq: latestSeq, message: 'The solver stopped unexpectedly' });
      }
      retire();
    };
    readyTimer = timers.setTimeout(() => {
      if (!ready) enterFallback();
    }, READY_MS);
  };

  return {
    start() {
      if (!fellBack && worker === null) spawn();
    },
    solve(text, plotVar = 0) {
      const wasBusy = busy;
      latestSeq++;
      request = { text, plotVar };
      sentAt = timers.now();
      busy = true;
      slow = false;
      stopSlow();
      if (ready || fellBack) armSlow();
      const msg = { type: 'solve', seq: latestSeq, text, plotVar };
      if (fellBack) viaFallback(msg);
      else {
        if (worker !== null && wasBusy) retire();
        if (worker === null) spawn();
        if (!fellBack) worker.postMessage(msg);
      }
      return latestSeq;
    },
    plot(plotVar) {
      if (answered !== latestSeq || latestSeq === 0) return false;
      const msg = { type: 'plot', seq: latestSeq, plotVar };
      if (fellBack) viaFallback(msg);
      else if (worker !== null) worker.postMessage(msg);
      else return false;
      return true;
    },
    cancel() {
      latestSeq++;
      if (busy) retire();
      finish();
    },
    terminate() {
      stopSlow();
      retire();
    },
    get mode() {
      return fellBack ? 'fallback' : 'worker';
    },
    get seq() {
      return latestSeq;
    },
    get busy() {
      return busy;
    }
  };
}
