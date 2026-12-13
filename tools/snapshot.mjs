import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = join(ROOT, 'tests', 'golden', 'phase0.json');

const view = new DataView(new ArrayBuffer(8));

export function hex(v) {
  view.setFloat64(0, v);
  let s = '';
  for (let i = 0; i < 8; i++) s += view.getUint8(i).toString(16).padStart(2, '0');
  return s;
}

export function parseSheets(text) {
  const body = text.endsWith('\n') ? text.slice(0, -1) : text;
  const out = [];
  let cur = null;
  for (const line of body.split('\n')) {
    const m = /^=== (\S+)$/.exec(line);
    if (m) {
      cur = { id: m[1], lines: [] };
      out.push(cur);
    } else if (cur) {
      cur.lines.push(line);
    } else if (line !== '') {
      throw new Error('text before the first sheet header');
    }
  }
  return out.map(s => ({ id: s.id, text: s.lines.join('\n') }));
}

export function readSheets(root = ROOT) {
  return parseSheets(readFileSync(join(root, 'tests', 'golden', 'sheets.txt'), 'utf8'));
}

const hexList = a => Array.from(a, hex);

export function snapshotSheet(oracle, text) {
  const rec = { status: null, trust: null, x: null, E: null, f: null, resid: null, notes: null, method: null, work: null, nodes: null, runs: null, ranges: null, unique: null, alts: null, err: null, out: null, threw: null };
  let M;
  try {
    M = oracle.build(text);
  } catch (e) {
    rec.threw = 'build: ' + e.message;
    return rec;
  }
  rec.out = M.out.map(o => o.k);
  if (M.err >= 0) {
    rec.err = { line: M.err, message: M.out[M.err].err };
    return rec;
  }
  let S;
  try {
    S = oracle.solve(M);
  } catch (e) {
    rec.threw = 'solve: ' + e.message;
    return rec;
  }
  rec.status = S.status;
  rec.trust = S.trust;
  rec.x = hexList(S.x);
  rec.E = hexList(S.E);
  rec.f = S.f == null ? null : hex(S.f);
  rec.resid = hex(S.resid);
  rec.notes = S.notes.map(n => (typeof n === 'string' ? n : n.text));
  rec.method = S.method === undefined ? null : S.method;
  rec.work = S.work;
  rec.nodes = S.nodes;
  rec.runs = S.runs;
  rec.ranges = S.ranges ? S.ranges.map(hexList) : null;
  rec.unique = S.unique === undefined ? null : S.unique;
  rec.alts = S.alts.length;
  return rec;
}

export function snapshotAll(oracle, sheets) {
  const out = {};
  for (const s of sheets) out[s.id] = snapshotSheet(oracle, s.text);
  return out;
}

const MOVED = /^Strict < and > are treated|^Nothing marked free\.|^A strict rule is tight/;
const BLANK = new Set(['empty', 'calc', 'false', 'ask', 'free']);
const TRUST = { proven: 'verified', verified: 'verified', local: 'unproven' };

export function legacyAsV2(rec) {
  const out = { ...rec };
  if (out.err) out.err = { line: out.err.line };
  if (out.notes) out.notes = out.notes.filter(n => !MOVED.test(n));
  if (out.status && out.trust !== null) out.trust = BLANK.has(out.status) ? null : TRUST[out.trust] || out.trust;
  if (out.status && out.method === null) out.method = '';
  return out;
}

export function v2Normal(rec) {
  const out = { ...rec };
  if (out.trust === 'exact') out.trust = 'verified';
  if (out.err) out.err = { line: out.err.line };
  if (out.notes) out.notes = out.notes.filter(n => !MOVED.test(n));
  return out;
}

const decode = h => Buffer.from(h, 'hex').readDoubleBE(0);

export function isNumericMethod(rec) {
  return typeof rec.method === 'string' && /^(Levenberg|augmented)/i.test(rec.method);
}

export function closeEnough(a, b, tol = 1e-6) {
  if (a.status !== b.status) return false;
  const near = (p, q) => Math.abs(p - q) <= tol * Math.max(1, Math.abs(p));
  if (a.x === null || b.x === null) return a.x === b.x;
  if (a.x.length !== b.x.length || !a.x.every((h, i) => near(decode(h), decode(b.x[i])))) return false;
  if ((a.f === null) !== (b.f === null)) return false;
  return a.f === null || near(decode(a.f), decode(b.f));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (existsSync(TARGET)) {
    process.stderr.write('tests/golden/phase0.json already exists; refusing to overwrite (locked file).\n');
    process.exit(2);
  }
  const oracle = await import(pathToFileURL(join(ROOT, 'tests', 'oracle', 'legacy.js')).href);
  const sheets = readSheets();
  const data = { version: 1, source: 'tests/oracle/legacy.js', sheets: snapshotAll(oracle, sheets) };
  writeFileSync(TARGET, JSON.stringify(data, null, 1) + '\n');
  process.stdout.write('wrote ' + sheets.length + ' sheets to tests/golden/phase0.json\n');
}
