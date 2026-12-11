import { build as buildModel } from './model/build.js';
import { solve as solveModel } from './solve.js';
import { toJSON } from './result.js';
import { lineViews, plotData } from './view.js';

const DEPENDENCIES = { build: buildModel, solve: solveModel };
let last = null;

export function handle(msg, post, deps = DEPENDENCIES) {
  try {
    if (msg.type === 'solve') {
      const M = deps.build(msg.text);
      if (M.err >= 0) return post({ type: 'error', seq: msg.seq, message: 'Line ' + (M.err + 1) + ': ' + M.out[M.err].err });
      const R = deps.solve(M, { onProgress: work => post({ type: 'progress', seq: msg.seq, work }) });
      last = { seq: msg.seq, M, R };
      return post({ type: 'result', seq: msg.seq, json: toJSON(R, msg.text), lines: lineViews(M, R), plot: plotData(M, R, msg.plotVar) });
    }
    if (msg.type === 'plot') return post({ type: 'plot', seq: msg.seq, plot: last && last.seq === msg.seq ? plotData(last.M, last.R, msg.plotVar) : null });
  } catch (e) {
    post({ type: 'error', seq: msg.seq, message: e instanceof Error ? e.message : String(e) });
    if (deps.strict) throw e;
  }
  return undefined;
}
