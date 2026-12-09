import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { run, count } from '/home/claude/work/perfect-cell/tests/lib/t.mjs';
const dirs = ['/home/claude/work/perfect-cell/tests/unit', '/home/claude/work/perfect-cell/tests/props'];
for (const dir of dirs) for (const f of readdirSync(dir).filter(f => f.endsWith('.test.mjs')).sort()) {
  const before = count();
  await import(pathToFileURL(join(dir, f)).href);
  console.log('#', f, count() - before);
}
const r = await run();
console.log(JSON.stringify({ pass: r.pass, fail: r.fail }));
process.exit(r.fail ? 1 : 0);
