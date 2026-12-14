import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { createRequire } from 'node:module';
import { count, run } from '../tests/lib/t.mjs';
import { extractLegacy } from './extract-legacy.mjs';
import { readSheets, snapshotSheet, hex, legacyAsV2, v2Normal, isNumericMethod, closeEnough as snapshotClose } from './snapshot.mjs';
import { engineFromDist } from './build.mjs';
import { value as hpValue } from '../tests/reference/hp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RANK = { exact: 4, enclosed: 3, verified: 2, unproven: 1 };
const LEGACY_TRUST = { proven: 'exact', verified: 'verified', local: 'unproven' };
const EXACT_FAMILIES = new Set(['lp', 'lpd', 'milp', 'qp', 'inf', 'sens']);
const LOCKED_FIELDS = ['id', 'family', 'sheet', 'expect', 'valuesWhen', 'trust', 'mustNot', 'values', 'valuesQ', 'valuesExpr', 'f', 'fExpr', 'tol', 'diagnostics', 'noDiagnostics', 'extra', 'phase', 'severity'];
const LOCKED_FILES = ['legacy/index.html', 'tests/oracle/legacy.js', 'tests/golden/phase0.json', 'tests/golden/allowed.json', 'tests/lib/t.mjs', 'tools/check.mjs', 'tools/lint.mjs', 'tools/mutate.mjs', 'tools/snapshot.mjs', 'tests/mutants.json'];
const FAMILY_ORDER = ['lp', 'lpd', 'milp', 'root', 'nlp', 'qp', 'cvx', 'trap', 'adv', 'err', 'inf', 'sens', 'unit', 'lang', 'words'];

const rel = (root, p) => relative(root, p).split('\\').join('/');
const sha = data => createHash('sha256').update(data).digest('hex');

export function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  if (typeof v === 'number' && !Number.isFinite(v)) return JSON.stringify(String(v));
  return JSON.stringify(v === undefined ? null : v);
}

export function caseHash(c) {
  const locked = {};
  for (const k of LOCKED_FIELDS) if (c[k] !== undefined) locked[k] = c[k];
  return sha(canonical(locked));
}

export function loadCorpus(root = ROOT) {
  const dir = join(root, 'tests', 'corpus');
  if (!existsSync(dir)) return [];
  const cases = [];
  const seen = new Set();
  for (const f of readdirSync(dir).filter(n => n.endsWith('.json') && n !== 'known-legacy-failures.json').sort()) {
    const list = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    if (!Array.isArray(list)) throw new Error(f + ' must hold an array');
    for (const c of list) {
      if (typeof c.id !== 'string' || seen.has(c.id)) throw new Error('missing or duplicate case id ' + c.id + ' in ' + f);
      seen.add(c.id);
      cases.push(c);
    }
  }
  cases.sort((a, b) => FAMILY_ORDER.indexOf(a.family) - FAMILY_ORDER.indexOf(b.family) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return cases;
}

const lower = s => String(s).toLowerCase();

export function oracleAdapter(oracle) {
  return {
    name: 'oracle',
    run(sheet) {
      const M = oracle.build(sheet);
      if (M.err >= 0) return { status: 'error', trust: null, values: {}, f: null, diagnostics: [{ code: 'LEGACY_ERROR', severity: 'error', line: M.err }], ranges: null, unique: null, altCount: 0, facts: {}, notes: [] };
      const S = oracle.solve(M);
      const values = {};
      M.names.forEach((n, i) => { values[lower(n)] = S.E[i]; });
      const ranges = S.ranges ? Object.fromEntries(S.ranges.map((r, j) => [lower(M.names[M.unk[j]]), r])) : null;
      return { status: S.status, trust: LEGACY_TRUST[S.trust] || null, values, f: S.f, diagnostics: [], ranges, unique: S.unique === undefined ? null : S.unique, altCount: S.alts.length, facts: {}, notes: S.notes };
    }
  };
}

export function engineAdapter(engine) {
  return {
    name: 'engine',
    run(sheet) {
      const M = engine.build(sheet);
      const diagnostics = M.diagnostics || [];
      if (M.err >= 0) return { status: 'error', trust: null, values: {}, f: null, diagnostics, ranges: null, unique: null, altCount: 0, facts: {}, notes: [] };
      const R = engine.solve(M);
      const values = {};
      M.names.forEach((n, i) => { values[lower(n)] = R.E[i]; });
      const ranges = R.ranges ? Object.fromEntries(R.ranges.map((r, j) => [lower(M.names[M.unk[j]]), r])) : null;
      const valuesQ = {};
      if (R.xq) M.unk.forEach((s, j) => { if (R.xq[j] !== null) valuesQ[lower(M.names[s])] = R.xq[j]; });
      const facts = { conflict: R.conflict ? R.conflict.lines.map(l => l + 1) : undefined, attained: R.attained, coverage: R.roots ? R.roots.coverage : undefined, roots: R.roots ? R.roots.list.length : undefined, gapMax: R.gap ? R.gap.upper - R.gap.lower : undefined };
      return { status: R.status, trust: R.trust, values, valuesQ, f: R.f, diagnostics: [...diagnostics, ...(R.diagnostics || [])], ranges, unique: R.unique, altCount: R.alts.length, facts, notes: R.notes || [], sensitivity: R.sensitivity, conflictFix: R.conflict ? R.conflict.fix : null };
    }
  };
}

const closeEnough = (a, b, tol) => typeof a === 'number' && Object.is(a, b) || (typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)));

export function evaluateCase(c, r) {
  const reasons = [];
  let wrongProven = false;
  const tol = c.tol !== undefined ? c.tol : EXACT_FAMILIES.has(c.family) ? 1e-9 : 1e-6;
  const statuses = Array.isArray(c.expect) ? c.expect : [c.expect];
  if (!statuses.includes(r.status)) reasons.push('status ' + r.status + ', want ' + statuses.join('|'));
  const rank = r.trust ? RANK[r.trust] || 0 : 0;
  let trustOnly = false;
  if (c.trust && rank < RANK[c.trust]) { reasons.push('trust ' + r.trust + ' is below ' + c.trust); trustOnly = true; }
  if (c.mustNot && r.trust && c.mustNot.includes(r.trust)) { reasons.push('trust ' + r.trust + ' is forbidden'); trustOnly = true; }
  const checkValues = c.valuesWhen ? r.status === c.valuesWhen : statuses.includes(r.status);
  let valueWrong = false;
  const compare = (what, actual, want, t) => {
    if (actual === undefined || actual === null || !closeEnough(actual, want, t)) {
      reasons.push(what + ' is ' + actual + ', want ' + want);
      valueWrong = true;
    }
  };
  if (checkValues) {
    for (const [n, want] of Object.entries(c.values || {})) compare(n, r.values[lower(n)], want, tol);
    for (const [n, expr] of Object.entries(c.valuesExpr || {})) compare(n, r.values[lower(n)], hpValue(expr), tol);
    if (c.f !== undefined && c.f !== null) compare('f', r.f, c.f, tol);
    if (c.fExpr) compare('f', r.f, hpValue(c.fExpr), tol);
    for (const [n, want] of Object.entries(c.valuesQ || {})) {
      if (!r.valuesQ || r.valuesQ[lower(n)] !== want) { reasons.push(n + ' exact form is ' + (r.valuesQ && r.valuesQ[lower(n)]) + ', want ' + want); valueWrong = true; }
    }
    const ex = c.extra || {};
    if (ex.ranges) for (const [n, want] of Object.entries(ex.ranges)) {
      const got = r.ranges && r.ranges[lower(n)];
      if (!got || !closeEnough(got[0], want[0], tol) || !closeEnough(got[1], want[1], tol)) { reasons.push('range of ' + n + ' is ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); valueWrong = true; }
    }
    if (ex.unique !== undefined && r.unique !== ex.unique) { reasons.push('unique is ' + r.unique + ', want ' + ex.unique); valueWrong = true; }
    if (ex.altsMin !== undefined && !(r.altCount >= ex.altsMin)) { reasons.push('alternatives ' + r.altCount + ' is below ' + ex.altsMin); valueWrong = true; }
    if (ex.valueSet) for (const [n, set] of Object.entries(ex.valueSet)) {
      const got = r.values[lower(n)];
      if (!set.some(w => closeEnough(got, w, tol))) { reasons.push(n + ' is ' + got + ', want one of ' + set.join(',')); valueWrong = true; }
    }
    for (const k of ['conflict', 'attained', 'roots', 'coverage', 'gapMax', 'price', 'fixLine', 'fixInsert']) {
      if (ex[k] === undefined) continue;
      const got = r.facts && r.facts[k];
      const ok = k === 'gapMax' ? typeof got === 'number' && got <= ex[k] : canonical(got) === canonical(ex[k]);
      if (!ok) reasons.push('fact ' + k + ' is ' + JSON.stringify(got === undefined ? null : got) + ', want ' + JSON.stringify(ex[k]));
    }
  }
  for (const d of c.diagnostics || []) {
    if (!r.diagnostics.some(x => x.code === d.code && x.line + 1 === d.line)) reasons.push('missing diagnostic ' + d.code + ' on line ' + d.line);
  }
  if (c.noDiagnostics && r.diagnostics.some(x => x.severity === 'error' || x.severity === 'warning')) reasons.push('unexpected error or warning diagnostics');
  if (valueWrong && rank >= RANK.enclosed) wrongProven = true;
  return { pass: reasons.length === 0, reasons, wrongProven, trustOnly: reasons.length > 0 && trustOnly && !valueWrong && statuses.includes(r.status) };
}

export function runCorpus(cases, adapter, phase, known) {
  const out = { total: 0, pass: 0, warn: 0, expectedFail: 0, failures: [], lines: [], wrongProven: [], infoWrongProven: [] };
  const knownSet = new Set(known || []);
  const legacyPhase = adapter.name === 'oracle';
  for (const c of cases) {
    if ((c.phase || 0) > phase) continue;
    out.total++;
    let r;
    try {
      r = adapter.run(c.sheet);
    } catch (e) {
      r = null;
      const bad = { pass: false, reasons: ['threw: ' + e.message], wrongProven: false, trustOnly: false };
      if (knownSet.has(c.id)) out.expectedFail++; else out.failures.push(c.id + ' ' + bad.reasons.join('; '));
      continue;
    }
    const v = evaluateCase(c, r);
    if (v.wrongProven) (legacyPhase && knownSet.has(c.id) ? out.infoWrongProven : out.wrongProven).push(c.id);
    if (knownSet.has(c.id)) {
      if (v.pass) out.failures.push('EXPECTED-FAIL PASSED ' + c.id);
      else out.expectedFail++;
      continue;
    }
    if (v.pass) { out.pass++; continue; }
    if (c.severity === 'warn' && v.trustOnly) { out.warn++; out.lines.push('warning ' + c.id + ' ' + v.reasons.join('; ')); out.pass++; continue; }
    out.failures.push(c.id + ' ' + v.reasons.join('; '));
  }
  return out;
}

export function readKnown(root = ROOT) {
  const p = join(root, 'tests', 'corpus', 'known-legacy-failures.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

export function lockEntries(root, cases) {
  const entries = new Map();
  for (const f of LOCKED_FILES) if (existsSync(join(root, f))) entries.set(f, sha(readFileSync(join(root, f))));
  for (const c of cases) entries.set('case:' + c.id, caseHash(c));
  return entries;
}

export function parseLock(text) {
  const m = new Map();
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const i = line.indexOf('  ');
    m.set(line.slice(i + 2), line.slice(0, i));
  }
  return m;
}

export function formatLock(entries) {
  return [...entries].map(([k, h]) => h + '  ' + k).join('\n') + '\n';
}

export function verifyLock(root, cases) {
  const p = join(root, 'tests', 'LOCK.sha256');
  if (!existsSync(p)) return ['LOCK MISSING tests/LOCK.sha256'];
  const locked = parseLock(readFileSync(p, 'utf8'));
  const now = lockEntries(root, cases);
  const bad = [];
  for (const [k, h] of locked) {
    if (!now.has(k)) bad.push('LOCK VIOLATION ' + k + ' (removed)');
    else if (now.get(k) !== h) bad.push('LOCK VIOLATION ' + k);
  }
  for (const [k] of now) if (!locked.has(k)) bad.push('LOCK UNLISTED ' + k + (k.startsWith('case:') ? ' (run --lock-new)' : ' (run --relock-tool)'));
  return bad;
}

export function readRatchet(root = ROOT) {
  const p = join(root, 'tests', 'ratchet.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

export function ratchetFailures(before, now) {
  if (!before) return [];
  const bad = [];
  for (const k of ['corpusPass', 'corpusTotal', 'unit']) if (now[k] < before[k]) bad.push('RATCHET ' + k + ' ' + now[k] + ' < ' + before[k]);
  return bad;
}

export function goldenFailures(oracle, root = ROOT) {
  const data = JSON.parse(readFileSync(join(root, 'tests', 'golden', 'phase0.json'), 'utf8'));
  const sheets = readSheets(root);
  const bad = [];
  let ok = 0;
  const ids = new Set(sheets.map(s => s.id));
  for (const id of Object.keys(data.sheets)) if (!ids.has(id)) bad.push('GOLDEN sheet ' + id + ' is not in sheets.txt');
  for (const s of sheets) {
    const want = data.sheets[s.id];
    if (!want) { bad.push('GOLDEN ' + s.id + ' has no snapshot'); continue; }
    if (canonical(snapshotSheet(oracle, s.text)) === canonical(want)) ok++;
    else bad.push('GOLDEN ' + s.id + ' differs from the snapshot');
  }
  return { ok, total: sheets.length, bad };
}

function allowedFailures(engine, sheet, fact) {
  const M = engine.build(sheet.text), diags = M.diagnostics || [], bad = [];
  const need = (kind, code) => {
    const d = diags.find(x => x.code === code && x.line + 1 === fact.line && (kind === 'any' || x.severity === kind));
    if (!d) bad.push('has no ' + code + ' on line ' + fact.line);
    return d;
  };
  if (fact.error) need('error', fact.error);
  if (fact.warning) {
    const d = need('warning', fact.warning);
    if (d && fact.fixInsert !== undefined && !(d.fix && d.fix.insert === fact.fixInsert)) bad.push('fix does not insert ' + fact.fixInsert);
  }
  if (fact.status || fact.residMax) {
    const R = M.err >= 0 ? null : engine.solve(M);
    if (!R) { bad.push('does not solve'); return bad; }
    if (fact.status && R.status !== fact.status) bad.push('status is ' + R.status + ', want ' + fact.status);
    if (fact.trustNot && fact.trustNot.includes(R.trust)) bad.push('trust is ' + R.trust);
    for (const [n, v] of Object.entries(fact.values || {})) {
      const i = M.names.findIndex(x => x.toLowerCase() === n);
      if (i < 0 || !(Math.abs(R.E[i] - v) <= 1e-6 * Math.max(1, Math.abs(v)))) bad.push(n + ' is ' + (i < 0 ? 'missing' : R.E[i]) + ', want ' + v);
    }
    if (fact.residMax === 'tol.audit' && !(R.resid <= M.tol.audit)) bad.push('residual ' + R.resid + ' exceeds tol.audit');
    if (fact.ifTrust && !['unproven', fact.ifTrust].includes(R.trust)) bad.push('trust is ' + R.trust);
  }
  return bad;
}

export function engineGoldenFailures(engine, root = ROOT, phase = 1) {
  const data = JSON.parse(readFileSync(join(root, 'tests', 'golden', 'phase0.json'), 'utf8'));
  const allowed = JSON.parse(readFileSync(join(root, 'tests', 'golden', 'allowed.json'), 'utf8'));
  const sheets = readSheets(root);
  const bad = [];
  let ok = 0;
  for (const s of sheets) {
    const snap = data.sheets[s.id];
    if (!snap) { bad.push('GOLDEN ' + s.id + ' has no snapshot'); continue; }
    let problems;
    if (allowed[s.id]) problems = allowedFailures(engine, s, allowed[s.id]);
    else {
      const want = legacyAsV2(snap), got = v2Normal(snapshotSheet(engine, s.text));
      if (phase < 3 && snap.trust === 'proven' && got.trust === 'exact') got.trust = want.trust;
      if (got.notes) got.notes = got.notes.filter(n => !/^Exactly infeasible; within tolerance|^A strict rule is tight/.test(n));
      const same = isNumericMethod(want) ? snapshotClose(want, got) : canonical(got) === canonical(want);
      problems = same ? [] : ['differs from the snapshot'];
    }
    if (problems.length === 0) ok++;
    else bad.push('GOLDEN ' + s.id + ' ' + problems[0]);
  }
  return { ok, total: sheets.length, bad };
}

export function parityFailures(a, b, cases) {
  const record = (engine, text) => {
    const M = engine.build(text);
    if (M.err >= 0) return { err: M.err, diagnostics: M.diagnostics || [] };
    const { ms, ...rest } = engine.solve(M);
    return { err: -1, diagnostics: M.diagnostics || [], result: rest };
  };
  return cases.filter(c => canonical(record(a, c.sheet)) !== canonical(record(b, c.sheet))).map(c => 'PARITY ' + c.id);
}

export async function importTests(dir, prefix) {
  const out = { files: 0, count: 0, bad: [] };
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter(n => n.endsWith('.test.mjs')).sort()) {
    const before = count();
    try {
      await import(pathToFileURL(join(dir, f)).href);
    } catch (e) {
      out.bad.push(prefix + f + ' failed to load: ' + e.message);
      continue;
    }
    const n = count() - before;
    if (n === 0) out.bad.push(prefix + f + ' registers no tests');
    out.files++;
    out.count += n;
  }
  return out;
}

async function runGroup(dir, prefix) {
  const loaded = await importTests(dir, prefix);
  const silent = process.stdout.write;
  let res;
  process.stdout.write = () => true;
  try { res = await run(); } finally { process.stdout.write = silent; }
  return { loaded, res };
}

export async function check({ root = ROOT, phase = 0, flags = {} } = {}) {
  const lines = [];
  const fail = [];
  const lint = await import('./lint.mjs');
  const lintBad = lint.lintAll(root);
  const lintOk = lintBad.length === 0;
  if (!lintOk) fail.push(...lintBad.map(b => 'LINT ' + b));
  const unit = await runGroup(join(root, 'tests', 'unit'), 'unit/');
  const props = await runGroup(join(root, 'tests', 'props'), 'props/');
  for (const g of [unit, props]) {
    fail.push(...g.loaded.bad);
    for (const f of g.res.failures) fail.push('TEST ' + f.name + ': ' + f.message.split('\n')[0]);
  }
  const cases = loadCorpus(root);
  const oracle = await import(pathToFileURL(join(root, 'tests', 'oracle', 'legacy.js')).href);
  let known = readKnown(root);
  let corpus;
  let engineMissing = false;
  if (phase === 0) {
    if (known === null) fail.push('corpus: tests/corpus/known-legacy-failures.json is missing');
    corpus = runCorpus(cases, oracleAdapter(oracle), 0, known || []);
  } else {
    const entry = join(root, 'src', 'engine', 'index.js');
    if (!existsSync(entry)) {
      engineMissing = true;
      corpus = { total: cases.length, pass: 0, warn: 0, expectedFail: 0, failures: ['engine: src/engine/index.js does not exist'], lines: [], wrongProven: [], infoWrongProven: [] };
    } else {
      const engine = await import(pathToFileURL(entry).href);
      corpus = runCorpus(cases, engineAdapter(engine), phase, []);
    }
  }
  fail.push(...corpus.failures.map(f => 'CORPUS ' + f));
  fail.push(...corpus.wrongProven.map(id => 'WRONG-PROVEN ' + id));
  lines.push(...corpus.lines, ...corpus.infoWrongProven.map(id => 'legacy WRONG-PROVEN ' + id + ' (expected on the oracle)'));
  if (known && phase === 0) {
    const bad = known.filter(id => !/^(adv|words)-/.test(id));
    if (bad.length) fail.push('KNOWN-FAILURES holds ids outside adv and words: ' + bad.join(','));
    if (!known.includes('adv-001')) fail.push('KNOWN-FAILURES must contain adv-001');
  }
  let golden = { ok: 0, total: 0, bad: [] };
  let parity = phase === 0 ? 'na' : 'missing';
  if (phase === 0) golden = goldenFailures(oracle, root);
  else if (!engineMissing) {
    const engine = await import(pathToFileURL(join(root, 'src', 'engine', 'index.js')).href);
    golden = engineGoldenFailures(engine, root, phase);
    const distPath = join(root, 'dist', 'perfect-cell.html');
    if (!existsSync(distPath)) fail.push('PARITY dist/perfect-cell.html does not exist');
    else {
      const sheets = readSheets(root).map(s => ({ id: 'golden:' + s.id, sheet: s.text }));
      const bad = parityFailures(engine, engineFromDist(readFileSync(distPath, 'utf8')), [...cases.filter(c => c.phase <= phase), ...sheets]);
      fail.push(...bad);
      parity = bad.length ? 'FAIL' : 'ok';
    }
  }
  fail.push(...golden.bad);
  const extractOk = existsSync(join(root, 'tests', 'oracle', 'legacy.js')) && readFileSync(join(root, 'tests', 'oracle', 'legacy.js'), 'utf8') === extractLegacy(readFileSync(join(root, 'legacy', 'index.html'), 'utf8'));
  if (!extractOk) fail.push('ORACLE tests/oracle/legacy.js is not the extraction of legacy/index.html');
  const lockBad = verifyLock(root, cases);
  fail.push(...lockBad);
  const before = readRatchet(root);
  const now = { corpusPass: corpus.pass, corpusTotal: corpus.total, unit: unit.res.pass };
  const ratchetBad = ratchetFailures(before, now);
  fail.push(...ratchetBad);
  const pass = fail.length === 0;
  const summary = 'CHECK phase=' + phase + ' lint=' + (lintOk ? 'ok' : 'FAIL') +
    ' unit=' + unit.res.pass + '/' + (unit.res.pass + unit.res.fail) +
    ' props=' + props.res.pass + '/' + (props.res.pass + props.res.fail) +
    ' corpus=' + (corpus.pass + corpus.expectedFail) + '/' + corpus.total + ' (warn ' + corpus.warn + (corpus.expectedFail ? ', expected-fail ' + corpus.expectedFail : '') + ')' +
    ' golden=' + golden.ok + '/' + golden.total +
    ' parity=' + parity +
    ' lock=' + (lockBad.length ? 'FAIL' : 'ok') +
    ' ratchet=' + now.corpusPass + '>=' + (before ? before.corpusPass : now.corpusPass) +
    ' RESULT=' + (pass ? 'PASS' : 'FAIL');
  if (pass && (!before || now.corpusPass > before.corpusPass || now.corpusTotal > before.corpusTotal || now.unit > before.unit)) {
    const next = before ? { corpusPass: Math.max(now.corpusPass, before.corpusPass), corpusTotal: Math.max(now.corpusTotal, before.corpusTotal), unit: Math.max(now.unit, before.unit) } : now;
    if (flags.writeRatchet !== false) writeFileSync(join(root, 'tests', 'ratchet.json'), JSON.stringify(next) + '\n');
  }
  return { pass, summary, failures: fail, lines };
}

export async function writeKnownFailures(root = ROOT) {
  const p = join(root, 'tests', 'corpus', 'known-legacy-failures.json');
  if (existsSync(p)) throw new Error('known-legacy-failures.json already exists; refusing to overwrite');
  const oracle = await import(pathToFileURL(join(root, 'tests', 'oracle', 'legacy.js')).href);
  const res = runCorpus(loadCorpus(root), oracleAdapter(oracle), 0, []);
  const ids = res.failures.map(f => f.split(' ')[0]);
  const outside = ids.filter(id => !/^(adv|words)-/.test(id));
  if (outside.length) throw new Error('these ids fail on the oracle and are not adv or words, a hand answer or case is wrong: ' + outside.join(', '));
  writeFileSync(p, JSON.stringify(ids, null, 1) + '\n');
  return ids;
}

export function lockNew(root = ROOT) {
  const p = join(root, 'tests', 'LOCK.sha256');
  const cases = loadCorpus(root);
  const now = lockEntries(root, cases);
  if (!existsSync(p)) {
    writeFileSync(p, formatLock(now));
    return { created: true, added: [...now.keys()].length };
  }
  const locked = parseLock(readFileSync(p, 'utf8'));
  const added = [];
  for (const [k, h] of now) if (k.startsWith('case:') && !locked.has(k)) { locked.set(k, h); added.push(k); }
  writeFileSync(p, formatLock(locked));
  return { created: false, added: added.length };
}

export function relockTool(root, path) {
  const p = join(root, 'tests', 'LOCK.sha256');
  if (!LOCKED_FILES.includes(path)) throw new Error(path + ' is not a lockable tool path');
  const locked = parseLock(readFileSync(p, 'utf8'));
  const old = locked.get(path) || null;
  const next = sha(readFileSync(join(root, path)));
  locked.set(path, next);
  writeFileSync(p, formatLock(locked));
  return { old, next };
}

async function main() {
  const args = process.argv.slice(2);
  const flag = n => args.includes(n);
  const val = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  try {
    if (flag('--write-known-failures')) {
      const ids = await writeKnownFailures();
      process.stdout.write('known legacy failures: ' + ids.join(', ') + '\n');
      return 0;
    }
    if (flag('--lock-new')) {
      const r = lockNew();
      process.stdout.write((r.created ? 'created tests/LOCK.sha256 with ' : 'appended ') + r.added + ' entries\n');
      return 0;
    }
    if (flag('--relock-tool')) {
      const r = relockTool(ROOT, val('--relock-tool'));
      process.stdout.write('old ' + r.old + '\nnew ' + r.next + '\n');
      return 0;
    }
    if (flag('--browser')) return await browser();
    const phase = Number(val('--phase') === undefined ? readFileSync(join(ROOT, 'PHASE'), 'utf8').trim() : val('--phase'));
    if (!Number.isInteger(phase) || phase < 0) throw new Error('--phase needs a non-negative integer');
    const res = await check({ root: ROOT, phase });
    for (const l of res.lines) process.stdout.write(l + '\n');
    for (const f of res.failures.slice(0, 20)) process.stdout.write(f + '\n');
    process.stdout.write(res.summary + '\n');
    if (!res.pass) return 1;
    if (flag('--mutate')) {
      const { runMutants } = await import('./mutate.mjs');
      const m = await runMutants({ root: ROOT, phase });
      for (const l of m.lines) process.stdout.write(l + '\n');
      process.stdout.write('MUTATE phase=' + phase + ' killed=' + m.killed + '/' + m.total + ' RESULT=' + (m.ok ? 'PASS' : 'FAIL') + '\n');
      return m.ok ? 0 : 1;
    }
    return 0;
  } catch (e) {
    process.stdout.write('ERROR ' + e.message + '\n');
    return 1;
  }
}

async function browser() {
  const dir = join(ROOT, 'tests', 'browser');
  const files = existsSync(dir) ? readdirSync(dir).filter(n => n.endsWith('.test.mjs')) : [];
  if (files.length === 0) {
    process.stdout.write('BROWSER none: tests/browser holds no tests\n');
    return 0;
  }
  try {
    createRequire(import.meta.url).resolve('playwright');
  } catch (e) {
    process.stdout.write('BROWSER SKIPPED: playwright not installed\n');
    return 3;
  }
  const got = await runGroup(dir, 'browser/');
  for (const b of got.loaded.bad) process.stdout.write(b + '\n');
  for (const f of got.res.failures) process.stdout.write('BROWSER FAIL ' + f.name + ': ' + f.message.split('\n')[0] + '\n');
  process.stdout.write('BROWSER ' + got.res.pass + '/' + (got.res.pass + got.res.fail) + '\n');
  return got.res.fail || got.loaded.bad.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().then(code => process.exit(code));
