import { readFileSync } from 'node:fs';
import { test, ok } from '../lib/t.mjs';
import * as engine from '../../src/engine/index.js';
import * as oracle from '../oracle/legacy.js';
import { readSheets } from '../../tools/snapshot.mjs';

const golden = Object.fromEntries(readSheets().map(s => [s.id, s.text]));
const adv = Object.fromEntries(JSON.parse(readFileSync(new URL('../corpus/adv.json', import.meta.url), 'utf8')).map(c => [c.id, c.sheet]));
const sheets = { 'det-wholecurve': golden['det-wholecurve'], 'det-chain': golden['det-chain'], 'adv-005': adv['adv-005'] };

for (const [id, text] of Object.entries(sheets)) {
  test('the work a whole-number or chained sheet needs stays within 10% of the baseline: ' + id, () => {
    ok(text, id + ' is missing');
    const was = oracle.solve(oracle.build(text)).work, now = engine.solve(engine.build(text)).work;
    ok(now <= 1.1 * was, id + ' needs ' + now + ' units of work against ' + was);
  });
}
