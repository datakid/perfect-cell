export function createSolveClient({ startWorker, fallback, delay = 160 }) {
  let id = 0;
  let active = null;
  function cancel() {
    id++;
    if (active) active.cancel();
  }
  function solve(sheet, { progress = () => {}, options = {} } = {}) {
    cancel();
    const request = id;
    return new Promise((resolve, reject) => {
      let worker, timer, fallbackTimer, closed = false, recovering = false;
      const stopWorker = () => { if (worker) worker.terminate(); worker = null; };
      function end(fn, value) {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        clearTimeout(fallbackTimer);
        stopWorker();
        if (active?.id === request) active = null;
        fn(value);
      }
      active = { id: request, cancel: () => end(reject, new DOMException('Superseded', 'AbortError')) };
      function recover(reason) {
        if (recovering || closed || id !== request) return;
        recovering = true;
        stopWorker();
        if (!fallback) return end(reject, new Error(reason));
        fallbackTimer = setTimeout(() => {
          if (closed || id !== request) return;
          Promise.resolve().then(() => fallback(sheet,options)).then(
            value => end(resolve, { value, fallbackReason: reason }), error => end(reject, error)
          );
        }, 0);
      }
      timer = setTimeout(() => { if (!closed && id === request) progress(); }, delay);
      try {
        worker = startWorker();
        worker.onmessage = ({ data }) => {
          if (id !== request || closed || recovering || data?.id !== request) return;
          if (data.ok) end(resolve, { value: data.value, fallbackReason: null });
          else end(reject, new Error(data.error || 'Worker solve failed'));
        };
        worker.onerror = event => recover(event.message || 'Worker unavailable');
        worker.onmessageerror = () => end(reject, new Error('Could not read worker result'));
        worker.postMessage({ id: request, sheet, options });
      } catch (error) {
        recover(error.message || 'Worker unavailable');
      }
    });
  }
  return { solve, cancel };
}

export function attachSolver(scope, solveSheet) {
  scope.onmessage = async event => {
    const data = event.data;
    if (!Number.isSafeInteger(data?.id) || typeof data.sheet !== 'string') return;
    try {
      const value = await solveSheet(data.sheet,data.options);
      scope.postMessage({ id: data.id, ok: true, value });
    } catch (error) {
      scope.postMessage({ id: data.id, ok: false, error: String(error?.message || error) });
    }
  };
}
