import { test, eq, ok, throws } from '../lib/t.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as oracle from '../oracle/legacy.js';
import { hex, parseSheets, snapshotSheet, readSheets } from '../../tools/snapshot.mjs';
import { extractLegacy } from '../../tools/extract-legacy.mjs';
import * as engine from '../../src/engine/index.js';
import { goldenFailures, engineGoldenFailures, parityFailures } from '../../tools/check.mjs';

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

const tamper = fn => ({ ...engine, solve: M => fn(engine.solve(M), M) });
const nudge = (R, d) => ({ ...R, x: R.x.map(v => v + d), E: R.E.map(v => v + d), f: R.f === null ? null : R.f + d });
const badIds = r => r.bad.map(b => b.split(' ')[1]).sort();

test('engineGoldenFailures accepts the real engine on all 74 sheets', () => {
  const r = engineGoldenFailures(engine);
  eq(r.bad, []);
  eq(r.ok, 74);
  eq(r.total, 74);
});

test('engineGoldenFailures holds exact sheets to the bit and numeric sheets to 1e-6', () => {
  const sheets = readSheets();
  const allowed = JSON.parse(readFileSync(new URL('../golden/allowed.json', import.meta.url), 'utf8'));
  const numeric = new Set(sheets.filter(s => !allowed[s.id] && /^(Levenberg|augmented)/i.test(snapshotSheet(oracle, s.text).method || '')).map(s => s.id));
  ok(numeric.size >= 5, 'the golden set should hold several numeric sheets');
  const tiny = engineGoldenFailures(tamper(R => R.status === 'calc' || !R.x.length ? R : nudge(R, 1e-9)));
  const big = engineGoldenFailures(tamper(R => R.status === 'calc' || !R.x.length ? R : nudge(R, 1e-3)));
  ok(badIds(tiny).length > 0, 'a nudge of 1e-9 must break at least one exact sheet');
  for (const id of badIds(tiny)) ok(!numeric.has(id), id + ' is numeric and must tolerate 1e-9');
  for (const id of numeric) ok(badIds(big).includes(id), id + ' must not tolerate 1e-3');
});

test('engineGoldenFailures notices a changed status on any sheet that is not an allowed exception', () => {
  const r = engineGoldenFailures(tamper(R => ({ ...R, status: R.status === 'optimal' ? 'solved' : R.status })));
  ok(badIds(r).length >= 3, 'optimal sheets should fail, got ' + badIds(r).join(','));
  ok(badIds(r).includes('g1-kink'), 'the listed status of g1-kink is optimal');
  ok(!badIds(r).includes('g7-sqr') && !badIds(r).includes('g7-cur'), 'sheets with no solve facts are checked by their diagnostics only');
});

test('engineGoldenFailures checks the listed facts of the allowed sheets', () => {
  const lose = (code, over) => ({ ...engine, build: text => { const M = engine.build(text); return { ...M, diagnostics: (M.diagnostics || []).map(d => d.code === code ? { ...d, ...over } : d) }; } });
  eq(badIds(engineGoldenFailures(lose('E_UNKNOWN_FUNCTION', { code: 'E_OTHER' }))), ['g7-sqr']);
  eq(badIds(engineGoldenFailures(lose('E_FUNCTION_ARITY', { line: 3 }))), ['g7-arity']);
  eq(badIds(engineGoldenFailures(lose('W_NAME_USED_ONCE', { fix: { insert: 'prize' } }))), ['g7-typo']);
  eq(badIds(engineGoldenFailures(tamper(R => (R.status === 'calc' && R.E.join() === '5,15' ? { ...R, E: [5, 16] } : R)))), ['g7-cur']);
  eq(badIds(engineGoldenFailures(lose('E_RESERVED_WORD', { code: 'E_X' }))), ['g7-above']);
  eq(badIds(engineGoldenFailures(tamper(R => ({ ...R, trust: R.status === 'optimal' ? 'exact' : R.trust })))).includes('g1-kink'), true);
  eq(badIds(engineGoldenFailures(tamper((R, M) => (M.ints && M.ints.length ? { ...R, resid: 0.5 } : R)))).includes('g3-whole'), true);
  eq(badIds(engineGoldenFailures(tamper(R => (R.status === 'optimal' && R.E.some(v => Math.abs(v - 5000) < 1e-6) ? nudge(R, 1) : R)))).includes('g1-kink'), true);
});

test('parityFailures is empty for equal engines and names each differing case', () => {
  const cases = [{ id: 'a', sheet: 'x = 2\nmaximize x\nx <= 9' }, { id: 'b', sheet: 'y + 1 = 4' }, { id: 'c', sheet: '' }];
  eq(parityFailures(engine, engine, cases), []);
  const other = tamper((R, M) => (M.names.includes('y') ? { ...R, x: R.x.map(v => v + 1) } : R));
  eq(parityFailures(engine, other, cases), ['PARITY b']);
  const slower = tamper(R => ({ ...R, ms: R.ms + 5 }));
  eq(parityFailures(engine, slower, cases), []);
  const diag = { ...engine, build: t => { const M = engine.build(t); return t === '' ? { ...M, diagnostics: [{ code: 'X', line: 0 }] } : M; } };
  eq(parityFailures(engine, diag, cases), ['PARITY c']);
});
