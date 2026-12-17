import fs from 'node:fs';
import path from 'node:path';
const root = process.argv[2];
const E = await import(path.join(root, 'src/engine/index.js'));
const eng = E.PerfectCell || E.default || E;
const sheets = JSON.parse(fs.readFileSync(process.argv[4] || '/tmp/fz/sheets.json', 'utf8'));
const out = [];
for (const s of sheets) {
  let r;
  const t0 = performance.now();
  try {
    const M = eng.build(s.sheet);
    r = eng.solve(M);
    out.push({ id: s.id, status: r.status, trust: r.trust, x: r.x, f: r.f, attained: r.attained, notes: (r.notes || []).map(n => n.code), names: M.names, ms: performance.now() - t0, diag: (M.diagnostics || []).map(d => d.code) });
  } catch (e) {
    out.push({ id: s.id, threw: String(e.message).slice(0, 100) });
  }
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
console.log('solved', out.length);
