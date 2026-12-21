import { test, eq, ok, count, run } from '../lib/t.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as oracle from '../oracle/legacy.js';
import { canonical, caseHash, evaluateCase, runCorpus, oracleAdapter, engineAdapter, lockEntries, parseLock, formatLock, verifyLock, ratchetFailures, loadCorpus, importTests } from '../../tools/check.mjs';

const res = over => ({ status: 'optimal', trust: 'verified', values: { x: 1 }, f: 2, diagnostics: [], ranges: null, unique: null, altCount: 0, facts: {}, ...over });
const kase = over => ({ id: 'lp-001', phase: 0, family: 'lp', sheet: 's', expect: 'optimal', ...over });
const tmp = () => mkdtempSync(join(tmpdir(), 'pc-check-'));

test('canonical ignores key order and encodes non-finite numbers', () => {
  eq(canonical({ b: 1, a: [2, { d: 1, c: 2 }] }), canonical({ a: [2, { c: 2, d: 1 }], b: 1 }));
  ok(canonical({ a: 1 }) !== canonical({ a: 2 }));
  ok(canonical(Infinity) !== canonical(-Infinity));
  ok(canonical(NaN) !== canonical(null));
});

test('caseHash covers every locked field and ignores free text', () => {
  const base = kase({ values: { x: 1 }, trust: 'verified', source: 'hand' });
  const h = caseHash(base);
  eq(caseHash({ ...base, source: 'something else' }), h);
  eq(caseHash({ source: 'hand', values: { x: 1 }, trust: 'verified', ...kase() }), h);
  for (const [k, v] of [['sheet', 't'], ['expect', 'solved'], ['trust', 'exact'], ['values', { x: 2 }], ['valuesWhen', 'solved'], ['mustNot', ['exact']], ['tol', 1], ['f', 3], ['fExpr', '1'], ['valuesExpr', { x: '1' }], ['valuesQ', { x: '1' }], ['diagnostics', []], ['noDiagnostics', true], ['extra', { unique: true }], ['phase', 1], ['severity', 'warn'], ['family', 'nlp'], ['id', 'lp-002']]) {
    ok(caseHash({ ...base, [k]: v }) !== h, 'field ' + k + ' must be hashed');
  }
});

test('evaluateCase checks status, including lists of acceptable statuses', () => {
  ok(evaluateCase(kase(), res()).pass);
  ok(!evaluateCase(kase(), res({ status: 'solved' })).pass);
  ok(evaluateCase(kase({ expect: ['optimal', 'unbounded'] }), res({ status: 'unbounded' })).pass);
  ok(!evaluateCase(kase({ expect: ['optimal', 'unbounded'] }), res({ status: 'infeasible' })).pass);
});

test('evaluateCase treats trust as a minimum and mustNot as a ban', () => {
  const c = kase({ trust: 'verified' });
  ok(evaluateCase(c, res({ trust: 'verified' })).pass);
  ok(evaluateCase(c, res({ trust: 'exact' })).pass);
  ok(evaluateCase(c, res({ trust: 'enclosed' })).pass);
  const low = evaluateCase(c, res({ trust: 'unproven' }));
  ok(!low.pass);
  ok(low.trustOnly);
  ok(!evaluateCase(c, res({ trust: null })).pass);
  const ban = kase({ mustNot: ['exact', 'verified'] });
  ok(!evaluateCase(ban, res({ trust: 'exact' })).pass);
  ok(!evaluateCase(ban, res({ trust: 'verified' })).pass);
  ok(evaluateCase(ban, res({ trust: 'unproven' })).pass);
  ok(evaluateCase(ban, res({ trust: null })).pass);
});

test('evaluateCase compares values with a relative tolerance and family defaults', () => {
  const strict = kase({ values: { x: 1 } });
  ok(evaluateCase(strict, res({ values: { x: 1 + 1e-10 } })).pass);
  ok(!evaluateCase(strict, res({ values: { x: 1 + 1e-7 } })).pass);
  const loose = kase({ family: 'nlp', values: { x: 1 } });
  ok(evaluateCase(loose, res({ values: { x: 1 + 5e-7 } })).pass);
  ok(!evaluateCase(loose, res({ values: { x: 1 + 5e-5 } })).pass);
  ok(evaluateCase(kase({ values: { x: 1 }, tol: 1e-3 }), res({ values: { x: 1.0005 } })).pass);
  ok(evaluateCase(kase({ values: { x: 1e6 } }), res({ values: { x: 1e6 + 5e-4 } })).pass);
  ok(!evaluateCase(kase({ values: { x: 1e6 } }), res({ values: { x: 1e6 + 5e-2 } })).pass);
  ok(evaluateCase(kase({ values: { x: 0 } }), res({ values: { x: 5e-10 } })).pass);
  ok(!evaluateCase(kase({ values: { x: 0 } }), res({ values: { x: 5e-8 } })).pass);
  ok(!evaluateCase(kase({ values: { Y: 1 } }), res({ values: { x: 1 } })).pass);
  ok(evaluateCase(kase({ values: { X: 1 } }), res({ values: { x: 1 } })).pass);
  ok(!evaluateCase(kase({ values: { x: 1 } }), res({ values: { x: NaN } })).pass);
  ok(evaluateCase(kase({ values: { x: Infinity } }), res({ values: { x: Infinity } })).pass);
});

test('evaluateCase checks goal values and high-precision expressions', () => {
  ok(evaluateCase(kase({ f: 2 }), res({ f: 2 })).pass);
  ok(!evaluateCase(kase({ f: 2 }), res({ f: 3 })).pass);
  ok(!evaluateCase(kase({ f: 2 }), res({ f: null })).pass);
  ok(evaluateCase(kase({ valuesExpr: { x: 'sqrt(2)' }, tol: 1e-9 }), res({ values: { x: Math.SQRT2 } })).pass);
  ok(!evaluateCase(kase({ valuesExpr: { x: 'sqrt(2)' }, tol: 1e-9 }), res({ values: { x: 1.4143 } })).pass);
  ok(evaluateCase(kase({ fExpr: 'exp(1)', tol: 1e-9 }), res({ f: Math.E })).pass);
  ok(evaluateCase(kase({ valuesQ: { x: '1/3' } }), res({ valuesQ: { x: '1/3' } })).pass);
  ok(!evaluateCase(kase({ valuesQ: { x: '1/3' } }), res({ valuesQ: { x: '2/6' } })).pass);
  ok(!evaluateCase(kase({ valuesQ: { x: '1/3' } }), res()).pass);
});

test('evaluateCase only checks values when the status says they mean something', () => {
  const g1 = kase({ expect: ['optimal', 'unbounded'], valuesWhen: 'optimal', values: { y: 5000 } });
  ok(evaluateCase(g1, res({ status: 'unbounded', values: { y: 0 } })).pass);
  ok(!evaluateCase(g1, res({ status: 'optimal', values: { y: 0 } })).pass);
  ok(evaluateCase(g1, res({ status: 'optimal', values: { y: 5000 } })).pass);
});

test('evaluateCase matches diagnostics by code and 1-based line', () => {
  const c = kase({ diagnostics: [{ code: 'W_NAME_USED_ONCE', line: 2 }] });
  ok(evaluateCase(c, res({ diagnostics: [{ code: 'W_NAME_USED_ONCE', severity: 'warning', line: 1 }] })).pass);
  ok(!evaluateCase(c, res({ diagnostics: [{ code: 'W_NAME_USED_ONCE', severity: 'warning', line: 0 }] })).pass);
  ok(!evaluateCase(c, res({ diagnostics: [{ code: 'E_OTHER', severity: 'warning', line: 1 }] })).pass);
  ok(!evaluateCase(c, res()).pass);
  const none = kase({ noDiagnostics: true });
  ok(evaluateCase(none, res({ diagnostics: [{ code: 'I_X', severity: 'info', line: 0 }] })).pass);
  ok(!evaluateCase(none, res({ diagnostics: [{ code: 'W_X', severity: 'warning', line: 0 }] })).pass);
  ok(!evaluateCase(none, res({ diagnostics: [{ code: 'E_X', severity: 'error', line: 0 }] })).pass);
});

test('evaluateCase checks ranges, uniqueness, alternatives and value sets', () => {
  const c = kase({ extra: { ranges: { x: [0, 10] }, unique: false, altsMin: 1, valueSet: { x: [3, 7] } } });
  const good = res({ values: { x: 3 }, ranges: { x: [0, 10] }, unique: false, altCount: 2 });
  ok(evaluateCase(c, good).pass);
  ok(!evaluateCase(c, { ...good, ranges: { x: [0, 9] } }).pass);
  ok(!evaluateCase(c, { ...good, ranges: null }).pass);
  ok(!evaluateCase(c, { ...good, unique: true }).pass);
  ok(!evaluateCase(c, { ...good, altCount: 0 }).pass);
  ok(!evaluateCase(c, { ...good, values: { x: 5 } }).pass);
  ok(evaluateCase(c, { ...good, values: { x: 7 } }).pass);
});

test('evaluateCase checks structured facts and demands them when absent', () => {
  const c = kase({ extra: { coverage: 'complete', roots: 2, gapMax: 1e-6, conflict: [2, 3] } });
  const facts = { coverage: 'complete', roots: 2, gapMax: 1e-8, conflict: [2, 3] };
  ok(evaluateCase(c, res({ facts })).pass);
  ok(!evaluateCase(c, res({ facts: { ...facts, coverage: 'incomplete' } })).pass);
  ok(!evaluateCase(c, res({ facts: { ...facts, gapMax: 1e-3 } })).pass);
  ok(!evaluateCase(c, res({ facts: { ...facts, conflict: [2] } })).pass);
  ok(!evaluateCase(c, res()).pass);
});

test('evaluateCase flags a wrong value only as WRONG-PROVEN when the label is strong', () => {
  const c = kase({ values: { x: 1 } });
  eq(evaluateCase(c, res({ trust: 'exact', values: { x: 2 } })).wrongProven, true);
  eq(evaluateCase(c, res({ trust: 'enclosed', values: { x: 2 } })).wrongProven, true);
  eq(evaluateCase(c, res({ trust: 'verified', values: { x: 2 } })).wrongProven, false);
  eq(evaluateCase(c, res({ trust: 'unproven', values: { x: 2 } })).wrongProven, false);
  eq(evaluateCase(c, res({ trust: 'exact', values: { x: 1 } })).wrongProven, false);
  eq(evaluateCase(c, res({ trust: 'exact', status: 'infeasible', values: { x: 2 } })).wrongProven, false);
  const wrongAndLow = evaluateCase(kase({ values: { x: 1 }, trust: 'exact' }), res({ trust: 'verified', values: { x: 2 } }));
  eq(wrongAndLow.trustOnly, false);
});

const fake = table => ({ name: 'engine', run: s => { const r = table[s]; if (r instanceof Error) throw r; return r; } });

test('runCorpus counts passes, failures and the phase filter', () => {
  const cases = [kase({ id: 'a-001', sheet: 'a', values: { x: 1 } }), kase({ id: 'a-002', sheet: 'b', values: { x: 1 } }), kase({ id: 'a-003', sheet: 'c', phase: 2 })];
  const out = runCorpus(cases, fake({ a: res(), b: res({ values: { x: 9 } }), c: res() }), 1, []);
  eq(out.total, 2);
  eq(out.pass, 1);
  eq(out.failures.length, 1);
  ok(out.failures[0].startsWith('a-002 '));
  eq(runCorpus(cases, fake({ a: res(), b: res(), c: res() }), 2, []).total, 3);
});

test('runCorpus handles known failures in both directions', () => {
  const cases = [kase({ id: 'adv-001', sheet: 'a', values: { x: 1 } }), kase({ id: 'adv-002', sheet: 'b', values: { x: 1 } })];
  const out = runCorpus(cases, fake({ a: res({ values: { x: 9 } }), b: res() }), 0, ['adv-001', 'adv-002']);
  eq(out.expectedFail, 1);
  eq(out.failures, ['EXPECTED-FAIL PASSED adv-002']);
  eq(out.pass, 0);
});

test('runCorpus downgrades a trust-only miss to a warning only for warn cases', () => {
  const warn = kase({ id: 'adv-004', sheet: 'a', trust: 'verified', severity: 'warn' });
  const block = kase({ id: 'adv-005', sheet: 'a', trust: 'verified' });
  const out = runCorpus([warn, block], fake({ a: res({ trust: 'unproven' }) }), 0, []);
  eq(out.warn, 1);
  eq(out.pass, 1);
  eq(out.failures.length, 1);
  ok(out.failures[0].startsWith('adv-005 '));
  const wrongValue = kase({ id: 'adv-006', sheet: 'a', values: { x: 5 }, severity: 'warn' });
  eq(runCorpus([wrongValue], fake({ a: res() }), 0, []).failures.length, 1);
});

test('runCorpus reports thrown errors as failures and never skips them', () => {
  const out = runCorpus([kase({ id: 'a-001', sheet: 'a' })], fake({ a: new Error('boom') }), 0, []);
  eq(out.failures.length, 1);
  ok(out.failures[0].includes('threw: boom'));
  const known = runCorpus([kase({ id: 'adv-001', sheet: 'a' })], fake({ a: new Error('boom') }), 0, ['adv-001']);
  eq(known.expectedFail, 1);
  eq(known.failures, []);
});

test('runCorpus makes WRONG-PROVEN fatal except for known failures on the oracle', () => {
  const c = kase({ id: 'adv-008', sheet: 'a', values: { x: 1 } });
  const wrong = fake({ a: res({ trust: 'exact', values: { x: 2 } }) });
  const live = runCorpus([c], wrong, 0, []);
  eq(live.wrongProven, ['adv-008']);
  const asOracle = runCorpus([c], { ...wrong, name: 'oracle' }, 0, ['adv-008']);
  eq(asOracle.wrongProven, []);
  eq(asOracle.infoWrongProven, ['adv-008']);
  const asEngine = runCorpus([c], wrong, 1, ['adv-008']);
  eq(asEngine.wrongProven, ['adv-008']);
});

test('oracleAdapter maps legacy results to the contract words', () => {
  const a = oracleAdapter(oracle);
  const r = a.run('x + y = 10\nx - y = 2');
  eq(r.status, 'solved');
  eq(r.trust, 'exact');
  eq(r.values.x, 6);
  eq(r.values.y, 4);
  eq(a.run('x + y = 10\nx >= 0\ny >= 0').unique, false);
  eq(a.run('x + y = 10\nx >= 0\ny >= 0').ranges.x, [0, 10]);
  eq(a.run('x = 2\ntolerance 5').status, 'error');
  eq(a.run('Price = 3').values.price, 3);
  eq(a.run('x^2 = 2\nx >= 0').trust, 'verified');
  eq(a.run('a + b = 10\na * b = 21').altCount >= 1, true);
});

test('engineAdapter maps a Result v2 and its model, converting line numbers', () => {
  const engine = {
    build: t => ({ names: ['X', 'y'], unk: [0, 1], err: -1, diagnostics: [{ code: 'I_X', severity: 'info', line: 0 }] }),
    solve: () => ({ status: 'optimal', trust: 'exact', E: [3, 4], f: 7, xq: ['3', null], ranges: [[0, 1], [2, 3]], unique: true, alts: [{}], notes: [], diagnostics: [], conflict: null, roots: null, gap: null, attained: true })
  };
  const r = engineAdapter(engine).run('s');
  eq(r.status, 'optimal');
  eq(r.values, { x: 3, y: 4 });
  eq(r.valuesQ, { x: '3' });
  eq(r.ranges, { x: [0, 1], y: [2, 3] });
  eq(r.altCount, 1);
  eq(r.facts.attained, true);
  const failing = engineAdapter({ build: () => ({ names: [], unk: [], err: 0, diagnostics: [{ code: 'E_X', severity: 'error', line: 0 }] }), solve: () => { throw new Error('must not run'); } });
  eq(failing.run('s').status, 'error');
});

test('the real corpus loads, has unique ids and sorted families', () => {
  const cases = loadCorpus();
  ok(cases.length >= 66);
  eq(new Set(cases.map(c => c.id)).size, cases.length);
  for (const c of cases) {
    ok(typeof c.sheet === 'string' && c.expect !== undefined && typeof c.source === 'string' && c.source.length > 0, c.id);
    ok(/^[a-z]+-\d{3,4}$/.test(c.id), c.id);
    eq(c.id.split('-')[0], c.family, c.id);
  }
});

const makeRoot = () => {
  const root = tmp();
  for (const d of ['tools', 'tests/lib', 'tests/oracle', 'tests/golden', 'legacy']) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, 'tools/check.mjs'), 'a');
  writeFileSync(join(root, 'tests/lib/t.mjs'), 'b');
  writeFileSync(join(root, 'tests/mutants.json'), '[]');
  return root;
};

test('lock files round-trip and detect every kind of change', () => {
  const root = makeRoot();
  try {
    const cases = [kase({ id: 'lp-001' }), kase({ id: 'lp-002', sheet: 't' })];
    const entries = lockEntries(root, cases);
    eq([...entries.keys()].sort(), ['case:lp-001', 'case:lp-002', 'tests/lib/t.mjs', 'tests/mutants.json', 'tools/check.mjs']);
    eq(parseLock(formatLock(entries)), entries);
    mkdirSync(join(root, 'tests'), { recursive: true });
    eq(verifyLock(root, cases), ['LOCK MISSING tests/LOCK.sha256']);
    writeFileSync(join(root, 'tests/LOCK.sha256'), formatLock(entries));
    eq(verifyLock(root, cases), []);
    writeFileSync(join(root, 'tools/check.mjs'), 'changed');
    eq(verifyLock(root, cases), ['LOCK VIOLATION tools/check.mjs']);
    writeFileSync(join(root, 'tools/check.mjs'), 'a');
    eq(verifyLock(root, [cases[0], kase({ id: 'lp-002', sheet: 'edited' })]), ['LOCK VIOLATION case:lp-002']);
    eq(verifyLock(root, [cases[0]]), ['LOCK VIOLATION case:lp-002 (removed)']);
    const extra = verifyLock(root, [...cases, kase({ id: 'lp-003' })]);
    eq(extra.length, 1);
    ok(extra[0].startsWith('LOCK UNLISTED case:lp-003'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('ratchet only allows counts to stay or rise', () => {
  const before = { corpusPass: 10, corpusTotal: 12, unit: 5 };
  eq(ratchetFailures(null, { corpusPass: 0, corpusTotal: 0, unit: 0 }), []);
  eq(ratchetFailures(before, { corpusPass: 10, corpusTotal: 12, unit: 5 }), []);
  eq(ratchetFailures(before, { corpusPass: 11, corpusTotal: 13, unit: 9 }), []);
  eq(ratchetFailures(before, { corpusPass: 9, corpusTotal: 12, unit: 5 }), ['RATCHET corpusPass 9 < 10']);
  eq(ratchetFailures(before, { corpusPass: 10, corpusTotal: 11, unit: 4 }).length, 2);
});

test('importTests counts registrations and rejects empty or broken test files', async () => {
  const dir = tmp();
  const lib = pathToFileURL(join(process.cwd(), 'tests', 'lib', 't.mjs')).href;
  try {
    writeFileSync(join(dir, 'good.test.mjs'), "import { test } from '" + lib + "';\ntest('one', () => {});\ntest('two', () => {});\n");
    writeFileSync(join(dir, 'empty.test.mjs'), 'export const nothing = 1;\n');
    writeFileSync(join(dir, 'broken.test.mjs'), 'export const = ;\n');
    writeFileSync(join(dir, 'ignored.mjs'), "import { test } from '" + lib + "';\ntest('never', () => {});\n");
    const before = count();
    const r = await importTests(dir, 'unit/');
    eq(r.files, 2);
    eq(r.count, 2);
    eq(count() - before, 2);
    eq(r.bad.length, 2);
    ok(r.bad.some(b => b === 'unit/empty.test.mjs registers no tests'));
    ok(r.bad.some(b => b.startsWith('unit/broken.test.mjs failed to load')));
    const write = process.stdout.write;
    process.stdout.write = () => true;
    try { await run(); } finally { process.stdout.write = write; }
    eq(count(), 0);
    eq((await importTests(join(dir, 'missing'), 'x/')).files, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
