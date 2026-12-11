import { readFileSync } from 'node:fs';
import * as oracle from '/home/claude/work/perfect-cell/tests/oracle/legacy.js';
import * as engine from '/home/claude/work/perfect-cell/src/engine/index.js';
import { snapshotSheet, legacyAsV2, v2Normal, isNumericMethod, closeEnough } from '/home/claude/work/perfect-cell/tools/snapshot.mjs';
const src = readFileSync('/home/claude/work/perfect-cell/tests/props/build.test.mjs', 'utf8');
const m = src.match(/function rng[\s\S]*?\n}\n/)[0];
const gen = src.slice(src.indexOf('const NAMES'), src.indexOf('const bitsOf'));
const { rng, sheet } = new Function(m + gen + '; return { rng, sheet };')();
const r = rng(0x5014E);
const T = new Map(); const ex = [];
for (let i = 0; i < 400; i++) {
  const text = sheet(r);
  if (/^\s*(maximi[sz]e|minimi[sz]e)\s+\(/im.test(text.replace(/[$€£]/g, ''))) continue;
  const a = legacyAsV2(snapshotSheet(oracle, text)), b = v2Normal(snapshotSheet(engine, text));
  if (!(isNumericMethod(a) && isNumericMethod(b))) continue;
  if (closeEnough(a, b)) continue;
  const k = a.status + ' -> ' + b.status + (a.status === b.status ? ' (x apart)' : '');
  T.set(k, (T.get(k) || 0) + 1);
  if (ex.length < 40 && a.status !== b.status) ex.push([k, text.replace(/\n/g, ' ; ').slice(0, 130)]);
}
console.log([...T].sort((p, q) => q[1] - p[1]).map(([k, v]) => v + '  ' + k).join('\n'));
ex.filter(e => /solved|optimal/.test(e[0].split(' -> ')[0]) && /infeasible/.test(e[0].split(' -> ')[1])).slice(0, 6).forEach(e => console.log(e[0], '|', e[1]));
