import { test, eq, ok, throws } from '../lib/t.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as oracle from '../oracle/legacy.js';
import { hex, parseSheets, snapshotSheet, readSheets } from '../../tools/snapshot.mjs';
import { extractLegacy } from '../../tools/extract-legacy.mjs';
import { goldenFailures } from '../../tools/check.mjs';

test('hex encodes doubles as big-endian IEEE 754', () => {
  eq(hex(1), '3ff0000000000000');
  eq(hex(-0), '8000000000000000');
  eq(hex(0), '0000000000000000');
  eq(hex(Infinity), '7ff0000000000000');
  eq(hex(-Infinity), 'fff0000000000000');
  eq(hex(NaN), '7ff8000000000000');
  eq(hex(0.1), '3fb999999999999a');
});

test('parseSheets keeps every sheet text exactly', () => {
  const text = '=== a\nx = 1\ny = 2\n=== b\n=== c\n   \t\n=== d\nlast\n\n';
  eq(parseSheets(text), [{ id: 'a', text: 'x = 1\ny = 2' }, { id: 'b', text: '' }, { id: 'c', text: '   \t' }, { id: 'd', text: 'last\n' }]);
  eq(parseSheets('=== only'), [{ id: 'only', text: '' }]);
  eq(parseSheets(''), []);
  throws(() => parseSheets('stray\n=== a\nx'), /before the first/);
});

test('the golden sheet file has 74 unique sheets with the specified groups', () => {
  const sheets = readSheets();
  eq(sheets.length, 74);
  eq(new Set(sheets.map(s => s.id)).size, 74);
  const ids = sheets.map(s => s.id);
  for (const id of ['ex1', 'ex7', 'core1', 'core5', 'tol1', 'tol7', 'det-chain', 'det-knapsack', 'det-wholecurve', 'g1-kink', 'g7-sqr', 'g7-cur', 'g7-above', 'g7-typo', 'g7-arity', 'g3-whole']) ok(ids.includes(id), id);
  eq(sheets.find(s => s.id === 'g1-kink').text, 'y <= min(x, 5000)\nmaximize y');
  eq(sheets.find(s => s.id === 'ph-empty').text, '');
  eq(ids.filter(i => i.startsWith('ph-')).length, 45);
});

test('snapshotSheet records results as exact bits and survives failures', () => {
  const r = snapshotSheet(oracle, 'x + y = 10\nx - y = 2');
  eq(r.status, 'solved');
  eq(r.trust, 'proven');
  eq(r.x, [hex(6), hex(4)]);
  eq(r.err, null);
  eq(r.threw, null);
  eq(r.out, ['con', 'con']);
  const e = snapshotSheet(oracle, 'x = 2\ntolerance 5');
  eq(e.err, { line: 1, message: 'tolerance must be a number from 1e-12 to 1e-3' });
  eq(e.status, null);
  const boom = snapshotSheet({ build: () => { throw new Error('bad'); }, solve: () => ({}) }, 's');
  eq(boom.threw, 'build: bad');
  const boom2 = snapshotSheet({ build: () => ({ out: [{ k: 'none' }], err: -1 }), solve: () => { throw new Error('worse'); } }, 's');
  eq(boom2.threw, 'solve: worse');
  eq(boom2.out, ['none']);
});

test('the oracle file is the verbatim extraction of the locked legacy copy', () => {
  const html = readFileSync(new URL('../../legacy/index.html', import.meta.url), 'utf8');
  eq(extractLegacy(html), readFileSync(new URL('../oracle/legacy.js', import.meta.url), 'utf8'));
  throws(() => extractLegacy('<script>nothing</script>'), /markers/);
  throws(() => extractLegacy('const FN = {\nconst HEAD = {\nconst SPEC = [\n1'), /not closed/);
});

test('legacy facts the plan relies on hold on the oracle', () => {
  const g1 = snapshotSheet(oracle, 'y <= min(x, 5000)\nmaximize y');
  eq(g1.status, 'unbounded');
  eq(g1.trust, 'proven');
  const sqr = snapshotSheet(oracle, 'sqr(x) = 4');
  eq(sqr.status, 'solved');
  const above = snapshotSheet(oracle, 'above = 3\ny = above + 1');
  eq(above.err.message, 'unfinished');
});

const goldenRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'pc-golden-'));
  mkdirSync(join(root, 'tests', 'golden'), { recursive: true });
  for (const f of ['sheets.txt', 'phase0.json']) copyFileSync(new URL('../golden/' + f, import.meta.url), join(root, 'tests', 'golden', f));
  return root;
};

test('goldenFailures accepts the real snapshot and reports each kind of drift', () => {
  const root = goldenRoot();
  try {
    const clean = goldenFailures(oracle, root);
    eq(clean.bad, []);
    eq(clean.ok, 74);
    eq(clean.total, 74);
    const path = join(root, 'tests', 'golden', 'phase0.json');
    const data = JSON.parse(readFileSync(path, 'utf8'));
    data.sheets.core1.status = 'optimal';
    delete data.sheets.core2;
    data.sheets.stray = data.sheets.core3;
    writeFileSync(path, JSON.stringify(data));
    const drift = goldenFailures(oracle, root);
    eq(drift.ok, 72);
    ok(drift.bad.includes('GOLDEN core1 differs from the snapshot'));
    ok(drift.bad.includes('GOLDEN core2 has no snapshot'));
    ok(drift.bad.includes('GOLDEN sheet stray is not in sheets.txt'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});
