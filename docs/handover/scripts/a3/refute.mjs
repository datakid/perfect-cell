import { readFileSync } from 'node:fs';
const R = '/home/claude/perfect-cell';
const oracle = await import(R + '/tests/oracle/legacy.js');
const engine = await import(R + '/src/engine/index.js');
const { environment, evaluate } = await import(R + '/src/engine/audit/evaluate.js');
const { residual } = await import(R + '/src/engine/audit/residual.js');
const { isNumericMethod, legacyAsV2, v2Normal, snapshotSheet } = await import(R + '/tools/snapshot.mjs');
const src = readFileSync(R + '/tests/props/build.test.mjs', 'utf8');
const m = src.match(/function rng[\s\S]*?\n}\n/)[0];
const gen = src.slice(src.indexOf('const NAMES'), src.indexOf('const bitsOf'));
const { rng, sheet } = new Function(m + gen + '; return { rng, sheet };')();
const tally = { n: 0, selfNew: 0, selfOld: 0, refNew: 0, refOld: 0 }, ex = { selfNew: [], selfOld: [], refNew: [], refOld: [] };
const seeds = process.argv[2] === 'one' ? [0x5014E] : [0x5014E, 0xABCDE, 0x12345];
for (const seed of seeds) {
  const r = rng(seed);
  for (let i = 0; i < (process.argv[2] === 'one' ? 400 : +process.argv[2] || 3000); i++) {
    const text = sheet(r);
    if (/^\s*(maximi[sz]e|minimi[sz]e)\s+\(/im.test(text.replace(/[$€£]/g, ''))) continue;
    let a, b, M, S, L;
    try { M = engine.build(text); S = engine.solve(M); L = oracle.solve(oracle.build(text)); a = legacyAsV2(snapshotSheet(oracle, text)); b = v2Normal(snapshotSheet(engine, text)); } catch (e) { continue; }
    if (!(isNumericMethod(a) && isNumericMethod(b))) continue;
    tally.n++;
    const pt = x => { const xs = Array.from(x); return { resid: residual(M, xs), g: M.obj ? M.obj.sign * evaluate(M.obj.ast, environment(M, xs)) : 0 }; };
    const pn = pt(S.x), po = pt(L.x), ta = M.tol.audit;
    const self = (st, p) => (st === 'solved' || st === 'optimal' || st === 'unbounded') && !(p.resid <= ta);
    const won = st => st === 'solved' || st === 'optimal' || st === 'unbounded';
    const refuted = (st, p, ost, q) => q.resid <= ta && ((st === 'infeasible' && (ost === 'solved' || ost === 'optimal')) || (st === 'optimal' && won(ost) && M.obj && q.g < p.g - 1e-6 * (1 + Math.abs(p.g))));
    if (self(S.status, pn)) { tally.selfNew++; ex.selfNew.push(text); }
    if (self(L.status, po)) { tally.selfOld++; ex.selfOld.push(text); }
    if (refuted(S.status, pn, L.status, po)) { tally.refNew++; ex.refNew.push([S.status, L.status, text]); }
    if (refuted(L.status, po, S.status, pn)) { tally.refOld++; ex.refOld.push(text); }
  }
}
console.log(JSON.stringify(tally));
for (const k of ['refNew']) { console.log('##', k); for (const t of ex[k].slice(0, 40)) console.log(JSON.stringify(t).slice(0, 170)); }
