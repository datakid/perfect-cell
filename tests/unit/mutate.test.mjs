import { test, eq, ok, throws } from '../lib/t.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runMutants, loadMutants } from '../../tools/mutate.mjs';

const fixture = () => {
  const dir = mkdtempSync(join(tmpdir(), 'pc-fixture-'));
  mkdirSync(join(dir, 'src'));
  mkdirSync(join(dir, 'tools'));
  mkdirSync(join(dir, 'tests'));
  writeFileSync(join(dir, 'src', 'x.js'), 'export const a = 1;\nexport const b = 2;\n');
  writeFileSync(join(dir, 'tools', 'check.mjs'), "import { readFileSync } from 'node:fs';\nconst t = readFileSync('src/x.js', 'utf8');\nprocess.exit(t.includes('a = 1') ? 0 : 1);\n");
  return dir;
};

const m = (id, find, replace, phase = 0, file = 'src/x.js') => ({ id, phase, file, find, replace });

test('mutate: a mutant that breaks the check is killed', async () => {
  const dir = fixture();
  try {
    const r = await runMutants({ root: dir, phase: 0, mutants: [m('K1', 'a = 1', 'a = 2')] });
    eq(r.total, 1);
    eq(r.killed, 1);
    eq(r.ok, true);
    eq(r.lines, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('mutate: a mutant the check does not notice survives and fails the run', async () => {
  const dir = fixture();
  try {
    const r = await runMutants({ root: dir, phase: 0, mutants: [m('S1', 'b = 2', 'b = 3')] });
    eq(r.ok, false);
    eq(r.killed, 0);
    eq(r.lines, ['SURVIVED S1']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('mutate: a mutant whose text moved is stale, never silently passed', async () => {
  const dir = fixture();
  try {
    const r = await runMutants({ root: dir, phase: 0, mutants: [m('T1', 'nowhere', 'x'), m('T2', 'a = 1', 'a = 2', 0, 'src/missing.js')] });
    eq(r.ok, false);
    eq(r.lines, ['MUTANT STALE T1', 'MUTANT STALE T2 (file missing)']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('mutate: only mutants up to the phase run, and the original tree is untouched', async () => {
  const dir = fixture();
  try {
    const r = await runMutants({ root: dir, phase: 1, mutants: [m('P1', 'a = 1', 'a = 2', 1), m('P2', 'a = 1', 'a = 2', 2)] });
    eq(r.total, 1);
    const none = await runMutants({ root: dir, phase: 0, mutants: [m('P3', 'a = 1', 'a = 2', 3)] });
    eq(none.total, 0);
    eq(none.ok, true);
    const again = await runMutants({ root: dir, phase: 0, mutants: [m('K2', 'a = 1', 'a = 2')] });
    eq(again.killed, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('mutate: a custom command decides the verdict by exit status', async () => {
  const dir = fixture();
  try {
    const alwaysPass = await runMutants({ root: dir, phase: 0, mutants: [m('C1', 'a = 1', 'a = 2')], command: [process.execPath, '-e', 'process.exit(0)'] });
    eq(alwaysPass.ok, false);
    const alwaysFail = await runMutants({ root: dir, phase: 0, mutants: [m('C2', 'b = 2', 'b = 3')], command: [process.execPath, '-e', 'process.exit(1)'] });
    eq(alwaysFail.ok, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('mutate: loadMutants validates the file', () => {
  const dir = fixture();
  try {
    eq(loadMutants(dir), []);
    writeFileSync(join(dir, 'tests', 'mutants.json'), JSON.stringify([m('A', 'x', 'y')]));
    eq(loadMutants(dir).length, 1);
    writeFileSync(join(dir, 'tests', 'mutants.json'), JSON.stringify([{ id: 'A', phase: 0, file: 'src/x.js', find: 'x' }]));
    throws(() => loadMutants(dir), /lacks replace/);
    writeFileSync(join(dir, 'tests', 'mutants.json'), JSON.stringify([m('A', 'x', 'y'), m('A', 'x', 'z')]));
    throws(() => loadMutants(dir), /duplicate/);
    writeFileSync(join(dir, 'tests', 'mutants.json'), JSON.stringify([m('A', 'x', 'y', 0, 'tools/check.mjs')]));
    throws(() => loadMutants(dir), /under src/);
    writeFileSync(join(dir, 'tests', 'mutants.json'), JSON.stringify([m('A', 'x', 'x')]));
    throws(() => loadMutants(dir), /does not change/);
    writeFileSync(join(dir, 'tests', 'mutants.json'), '{}');
    throws(() => loadMutants(dir), /array/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const bundled = () => {
  const dir = fixture();
  mkdirSync(join(dir, 'dist'));
  writeFileSync(join(dir, 'tools', 'build.mjs'), "import { readFileSync, writeFileSync } from 'node:fs';\nconst t = readFileSync('src/x.js', 'utf8');\nif (t.includes('BREAK')) throw new Error('bundle failed');\nwriteFileSync('dist/out.txt', t);\n");
  writeFileSync(join(dir, 'tools', 'check.mjs'), "import { readFileSync } from 'node:fs';\nconst t = readFileSync('src/x.js', 'utf8');\nprocess.exit(readFileSync('dist/out.txt', 'utf8') === t && t.includes('a = 1') ? 0 : 1);\n");
  writeFileSync(join(dir, 'dist', 'out.txt'), 'export const a = 1;\nexport const b = 2;\n');
  return dir;
};

test('mutate: dist is rebuilt in the copy, so a stale bundle never kills a mutant', async () => {
  const dir = bundled();
  try {
    const r = await runMutants({ root: dir, phase: 0, mutants: [m('S1', 'b = 2', 'b = 3'), m('K1', 'a = 1', 'a = 2')] });
    eq(r.lines, ['SURVIVED S1']);
    eq(r.killed, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('mutate: a mutant that stops the bundle from building is killed', async () => {
  const dir = bundled();
  try {
    const r = await runMutants({ root: dir, phase: 0, mutants: [m('B1', 'b = 2', 'BREAK')] });
    eq(r.killed, 1);
    eq(r.ok, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
