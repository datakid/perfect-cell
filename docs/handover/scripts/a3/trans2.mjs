import { readFileSync } from 'node:fs';
const R = process.env.ROOT || '/home/claude/perfect-cell';
const oracle = await import(R + '/tests/oracle/legacy.js');
const engine = await import(R + '/src/engine/index.js');
const { snapshotSheet, legacyAsV2, v2Normal, isNumericMethod, closeEnough } = await import(R + '/tools/snapshot.mjs');
const src = readFileSync(R + '/tests/props/build.test.mjs', 'utf8');
const m = src.match(/function rng[\s\S]*?\n}\n/)[0];
const gen = src.slice(src.indexOf('const NAMES'), src.indexOf('const bitsOf'));
const { rng, sheet } = new Function(m + gen + '; return { rng, sheet };')();
const T = new Map(), ex = {};
let total = 0;
for (const seed of [0x5014E, 0xABCDE, 0x12345]) {
  const r = rng(seed);
  for (let i = 0; i < 3000; i++) {
    const text = sheet(r);
    if (/^\s*(maximi[sz]e|minimi[sz]e)\s+\(/im.test(text.replace(/[$€£]/g, ''))) continue;
    let a, b;
    try { a = legacyAsV2(snapshotSheet(oracle, text)); b = v2Normal(snapshotSheet(engine, text)); } catch (e) { continue; }
    if (!(isNumericMethod(a) && isNumericMethod(b))) continue;
    total++;
    if (closeEnough(a, b)) { T.set('close', (T.get('close') || 0) + 1); continue; }
    const k = a.status + ' -> ' + b.status;
    T.set(k, (T.get(k) || 0) + 1);
    (ex[k] ||= []).push(text);
  }
}
console.log('numeric sheets', total);
console.log([...T].sort((p, q) => q[1] - p[1]).map(([k, v]) => v + '  ' + k).join('\n'));
import { writeFileSync } from 'node:fs';
writeFileSync('ex.json', JSON.stringify(ex));
