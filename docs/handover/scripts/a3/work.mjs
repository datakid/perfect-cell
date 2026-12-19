import { readFileSync } from 'node:fs';
const R = process.env.ROOT || '/home/claude/perfect-cell';
const oracle = await import('/home/claude/perfect-cell/tests/oracle/legacy.js');
const engine = await import(R + '/src/engine/index.js');
const { readSheets } = await import('/home/claude/perfect-cell/tools/snapshot.mjs');
const sheets = Object.fromEntries(readSheets().map(s => [s.id, s.text]));
for (const c of JSON.parse(readFileSync('/home/claude/perfect-cell/tests/corpus/adv.json', 'utf8'))) sheets[c.id] = c.sheet;
const best = (E, text) => { let b = Infinity; for (let i = 0; i < 25; i++) { const t0 = performance.now(); E.solve(E.build(text)); b = Math.min(b, performance.now() - t0); } return b; };
for (const id of (process.argv[2] || 'det-wholecurve,det-chain,adv-005').split(',')) {
  const text = sheets[id], L = oracle.solve(oracle.build(text)), S = engine.solve(engine.build(text));
  console.log(id.padEnd(15), 'legacy work', String(L.work).padStart(9), 'runs', L.runs, 'min', best(oracle, text).toFixed(1).padStart(6), '| engine work', String(S.work).padStart(9), 'runs', S.runs, 'min', best(engine, text).toFixed(1).padStart(6));
}
