import { test, eq, ok, throws } from '../lib/t.mjs';
import { readFileSync } from 'node:fs';
import * as oracle from '../oracle/legacy.js';
import * as engine from '../../src/engine/index.js';
import { readSheets, snapshotSheet, legacyAsV2, v2Normal, isNumericMethod, closeEnough } from '../../tools/snapshot.mjs';
import { loadCorpus, oracleAdapter, engineAdapter, canonical } from '../../tools/check.mjs';
import { bundle, engineFromDist, collect, parseModule, emit } from '../../tools/build.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const dist = () => readFileSync(ROOT + 'dist/perfect-cell.html', 'utf8');
const FIXED = new Set(['g7-arity', 'g7-sqr', 'g1-kink']);
const TOL_NOTE = 'Exactly infeasible; within tolerance 1e−3 at these values';
const withoutTolNote = g => (g.notes ? { ...g, notes: g.notes.filter(n => n !== TOL_NOTE && !/^A strict rule is tight/.test(n)) } : g);
const tolNotes = g => (g.notes ? g.notes.filter(n => n === TOL_NOTE).length : 0);
const project = r => ({ status: r.status, values: r.values, f: r.f, ranges: r.ranges, unique: r.unique, altCount: r.altCount, notes: r.notes.map(n => (typeof n === 'string' ? n : n.text)).filter(n => !/^Strict < and > are treated|^Nothing marked free\./.test(n)) });

test('the engine gives the oracle snapshot on every golden sheet it was not meant to change', () => {
  const sheets = readSheets();
  eq(sheets.length, 74);
  for (const s of sheets) {
    if (FIXED.has(s.id)) continue;
    const want = legacyAsV2(snapshotSheet(oracle, s.text)), full = v2Normal(snapshotSheet(engine, s.text)), got = withoutTolNote(full);
    eq(tolNotes(full), s.id === 'tol4' ? 1 : 0, s.id);
    if (isNumericMethod(want)) ok(closeEnough(want, got), s.id + ' is not within 1e-6 of the oracle');
    else eq(canonical(got), canonical(want), s.id);
  }
  eq(engine.build('y = sqrt(4, 9)').diagnostics.map(d => [d.code, d.line]), [['E_FUNCTION_ARITY', 0]]);
  eq(engine.build('sqr(x) = 4').diagnostics.map(d => [d.code, d.line]), [['E_UNKNOWN_FUNCTION', 0]]);
});

test('the engine gives the oracle answer on every corpus sheet it was not meant to change', () => {
  const a = oracleAdapter(oracle), b = engineAdapter(engine);
  const cases = loadCorpus();
  ok(cases.length >= 66);
  const known = new Set(JSON.parse(readFileSync(ROOT + 'tests/corpus/known-legacy-failures.json', 'utf8')));
  for (const c of cases) {
    if (known.has(c.id)) continue;
    const x = project(a.run(c.sheet)), y = project(b.run(c.sheet));
    eq(y.status, x.status, c.id);
    if (x.status === 'solved' || x.status === 'optimal' || x.status === 'calc') for (const k of c.values ? Object.keys(c.values) : Object.keys(x.values)) ok(Math.abs(y.values[k] - x.values[k]) <= 1e-6 * Math.max(1, Math.abs(x.values[k])), c.id + ' ' + k + ': ' + y.values[k] + ' vs ' + x.values[k]);
  }
});

test('the engine section of dist, run in a vm, gives the oracle snapshot', () => {
  const api = engineFromDist(dist());
  eq(Object.keys(api).sort(), ['build', 'examples', 'fromJSON', 'solve', 'spec', 'toJSON', 'version']);
  for (const s of readSheets()) {
    if (FIXED.has(s.id)) continue;
    const want = legacyAsV2(snapshotSheet(oracle, s.text)), full = v2Normal(snapshotSheet(api, s.text)), got = withoutTolNote(full);
    eq(tolNotes(full), s.id === 'tol4' ? 1 : 0, s.id);
    if (isNumericMethod(want)) ok(closeEnough(want, got), s.id + ' is not within 1e-6 of the oracle');
    else eq(canonical(got), canonical(want), s.id);
  }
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
