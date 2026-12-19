import { pathToFileURL } from 'node:url';
import { readdirSync } from 'node:fs';
const root = process.cwd();
const re = new RegExp(process.env.TESTS || '.');
const { run } = await import(pathToFileURL(root + '/tests/lib/t.mjs').href);
const files = readdirSync(root + '/tests/unit').filter(n => n.endsWith('.test.mjs') && re.test(n));
let bad = 0;
for (const f of files) { try { await import(pathToFileURL(root + '/tests/unit/' + f).href); } catch (e) { bad++; } }
const w = process.stdout.write; process.stdout.write = () => true;
const res = await run();
process.stdout.write = w;
process.exit(res.fail || bad ? 1 : 0);
