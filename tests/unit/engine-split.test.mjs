import { test, eq, ok, throws } from '../lib/t.mjs';
import { readFileSync } from 'node:fs';
import * as oracle from '../oracle/legacy.js';
import * as engine from '../../src/engine/index.js';
import { readSheets, snapshotSheet } from '../../tools/snapshot.mjs';
import { loadCorpus, oracleAdapter, canonical } from '../../tools/check.mjs';
import { bundle, engineFromDist, collect, parseModule, emit } from '../../tools/build.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const dist = () => readFileSync(ROOT + 'dist/perfect-cell.html', 'utf8');
const FIXED = new Set(['g7-arity', 'g7-sqr', 'g1-kink']);
const MOVED = /^Strict < and > are treated|^Nothing marked free\./;
const norm = rec => {
  if (rec.err) rec.err = { line: rec.err.line };
  if (rec.notes) rec.notes = rec.notes.filter(n => !MOVED.test(n));
  return rec;
};
const plain = r => ({ ...r, notes: r.notes.filter(n => !MOVED.test(n)) });

test('the engine gives the oracle snapshot on every golden sheet it was not meant to change', () => {
  const sheets = readSheets();
  eq(sheets.length, 74);
  for (const s of sheets) {
    if (FIXED.has(s.id)) continue;
    eq(canonical(norm(snapshotSheet(engine, s.text))), canonical(norm(snapshotSheet(oracle, s.text))), s.id);
  }
  eq(engine.build('y = sqrt(4, 9)').diagnostics.map(d => [d.code, d.line]), [['E_FUNCTION_ARITY', 0]]);
  eq(engine.build('sqr(x) = 4').diagnostics.map(d => [d.code, d.line]), [['E_UNKNOWN_FUNCTION', 0]]);
});

test('the split engine gives the oracle answer on every corpus sheet', () => {
  const a = oracleAdapter(oracle), b = oracleAdapter(engine);
  const cases = loadCorpus();
  ok(cases.length >= 66);
  const known = new Set(JSON.parse(readFileSync(ROOT + 'tests/corpus/known-legacy-failures.json', 'utf8')));
  for (const c of cases) {
    if (known.has(c.id)) continue;
    const x = a.run(c.sheet), y = b.run(c.sheet);
    eq(canonical(plain(y)), canonical(plain(x)), c.id);
  }
});

test('the engine section of dist, run in a vm, gives the oracle snapshot', () => {
  const api = engineFromDist(dist());
  eq(Object.keys(api).sort(), ['build', 'examples', 'linear', 'milp', 'simplex', 'solve', 'spec']);
  for (const s of readSheets()) if (!FIXED.has(s.id)) eq(canonical(norm(snapshotSheet(api, s.text))), canonical(norm(snapshotSheet(oracle, s.text))), s.id);
});

test('dist is exactly what the bundler produces and the page boots from it', () => {
  ok(dist() === bundle(ROOT).html, 'dist is stale: run node tools/build.mjs');
  ok(dist().includes('/*ENGINE-BEGIN*/') && dist().includes('/*ENGINE-END*/'));
  ok(!dist().includes('src/main.js'));
});

test('the module graph has no cycle and keeps the engine free of UI imports', () => {
  const engineGraph = collect(ROOT, ['src/engine/index.js']);
  for (const [path, mod] of engineGraph.modules) {
    ok(path.startsWith('src/engine/') || path.startsWith('src/data/'), path + ' is outside the engine and data folders');
    for (const im of mod.imports) ok(!im.from.startsWith('src/ui/'), path + ' imports the UI');
  }
  const app = collect(ROOT, ['src/main.js']);
  ok(app.order[app.order.length - 1] === 'src/main.js');
});

test('parseModule reads imports with aliases and exports at column 0', () => {
  const m = parseModule('src/a/b.js', "import { x, y as z } from '../c.js';\nexport const q = 1;\nexport function f() { return q; }\nconst hidden = 2;\n");
  eq(m.imports, [{ from: 'src/c.js', names: [{ name: 'x', alias: 'x' }, { name: 'y', alias: 'z' }] }]);
  eq(m.exports, ['q', 'f']);
  eq(m.body, 'const q = 1;\nfunction f() { return q; }\nconst hidden = 2;');
});

test('parseModule and emit reject forms the bundler cannot handle', () => {
  throws(() => parseModule('src/a.js', "import * as x from './b.js';\n"), /unsupported import/);
  throws(() => parseModule('src/a.js', "import x from './b.js';\n"), /unsupported import/);
  throws(() => parseModule('src/a.js', 'export default 1;\n'), /unsupported export/);
  throws(() => parseModule('src/a.js', 'export { a };\n'), /unsupported export/);
  const mods = new Map([['src/a.js', parseModule('src/a.js', "import { nope } from './b.js';\n")], ['src/b.js', parseModule('src/b.js', 'export const yes = 1;\n')]]);
  throws(() => emit(mods.get('src/a.js'), mods), /does not export/);
});

test('emit wraps each module in a strict scope with aliased destructuring', () => {
  const mods = new Map([['src/a.js', parseModule('src/a.js', "import { yes as no } from './b.js';\nexport const out = no;\n")], ['src/b.js', parseModule('src/b.js', 'export const yes = 1;\n')]]);
  const text = emit(mods.get('src/a.js'), mods);
  ok(text.startsWith('const __m_a = (() => {\n\'use strict\';'));
  ok(text.includes('const { yes: no } = __m_b;'));
  ok(text.endsWith('return { out };\n})();'));
});
