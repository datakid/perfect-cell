import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { bank } from './bank.mjs';

const [target, outFile, tasksArg] = process.argv.slice(2);
const tasks = new Set((tasksArg || 'L1b,L2,N1,N3,W4,W1').split(','));
const treeRoot = target === 'orig' ? '/tmp/wt/trunk' : target;
const entry = target === 'orig' ? 'tests/oracle/legacy.js' : 'src/engine/index.js';
const eng = await import(pathToFileURL(path.join(treeRoot, entry)).href);

const run = sheet => {
  const t0 = performance.now();
  try {
    const M = eng.build(sheet);
    const r = eng.solve(M);
    const names = (M && M.names) || [];
    const values = {};
    const vec = r.E && r.E.length === names.length ? r.E : r.x;
    if (vec) names.forEach((n, i) => { if (!String(n).includes('$')) values[n] = vec[i]; });
    return {
      status: r.status, trust: r.trust ?? null, f: r.f ?? null, values,
      notes: (r.notes || []).map(n => n.code || String(n)),
      codes: (r.diagnostics || []).map(d => d.code),
      ms: Math.round(performance.now() - t0),
    };
  } catch (e) {
    return { threw: String(e && e.message).slice(0, 140), ms: Math.round(performance.now() - t0) };
  }
};

const res = {};
for (const s of bank()) {
  if (!tasks.has(s.task)) continue;
  res[s.id] = run(s.sheet);
}
fs.writeFileSync(outFile, JSON.stringify(res));
console.log(path.basename(treeRoot), target === 'orig' ? 'orig' : '', Object.keys(res).length, 'sheets');
