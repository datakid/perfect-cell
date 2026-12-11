import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { run } from '/home/claude/work/perfect-cell/tests/lib/t.mjs';
const dir = '/home/claude/work/perfect-cell/tests/browser';
for (const f of readdirSync(dir).filter(f => f.endsWith('.test.mjs')).sort()) await import(pathToFileURL(join(dir, f)).href);
const r = await run();
console.log(JSON.stringify({ pass: r.pass, fail: r.fail }));
process.exit(r.fail ? 1 : 0);
