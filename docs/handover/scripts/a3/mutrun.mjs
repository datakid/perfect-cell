import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const R = '/home/claude/perfect-cell';
const { runMutants } = await import(R + '/tools/mutate.mjs');
const listPath = process.argv[2], resPath = listPath.replace('.json', '.res.json'), budget = +process.argv[3] || 240;
const mode = process.argv[4] || 'subset';
const list = JSON.parse(readFileSync(listPath, 'utf8'));
const res = existsSync(resPath) ? JSON.parse(readFileSync(resPath, 'utf8')) : {};
const t0 = Date.now();
for (const m of list) {
  if (res[m.id]) continue;
  if ((Date.now() - t0) / 1000 > budget) break;
  const r = await runMutants({ root: R, phase: 1, mutants: [m], command: ['timeout', '90', process.execPath, mode === 'subset' ? '/home/claude/work/fast2.mjs' : '/home/claude/work/fast.mjs'] });
  res[m.id] = r.killed === 1 ? 'killed' : 'SURVIVED';
  writeFileSync(resPath, JSON.stringify(res));
}
console.log('done', Object.keys(res).length, 'of', list.length, 'survivors:', Object.entries(res).filter(([, v]) => v !== 'killed').map(([k]) => k).join(' '));
