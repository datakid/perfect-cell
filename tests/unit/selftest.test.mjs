import { readdirSync, readFileSync } from 'node:fs';
import { test, eq } from '../lib/t.mjs';
import * as engine from '../../src/engine/index.js';
import * as page from '../../src/data/judge.js';
import * as gate from '../../tools/check.mjs';
import { value } from '../reference/hp.mjs';
import { FILES } from '../../src/ui/selftest.js';

const dir = new URL('../corpus/', import.meta.url);
const files = readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'known-legacy-failures.json').map(f => f.slice(0, -5)).sort();

test('the self-test loads every corpus file', () => {
  eq([...FILES].sort().join(), files.join());
});

test('the self-test judges a corpus sheet as the gate does', () => {
  const mine = page.engineAdapter(engine), theirs = gate.engineAdapter(engine);
  for (const f of files) for (const c of JSON.parse(readFileSync(new URL(f + '.json', dir), 'utf8')).slice(0, 4)) {
    const bent = { ...c, expect: 'never' };
    for (const k of [c, bent]) eq(JSON.stringify(page.evaluateCase(k, mine.run(k.sheet), value)), JSON.stringify(gate.evaluateCase(k, theirs.run(k.sheet))));
  }
});
