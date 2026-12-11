import { readFileSync, writeFileSync, existsSync, mkdtempSync, cpSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function loadMutants(root) {
  const p = join(root, 'tests', 'mutants.json');
  if (!existsSync(p)) return [];
  const list = JSON.parse(readFileSync(p, 'utf8'));
  if (!Array.isArray(list)) throw new Error('tests/mutants.json must hold an array');
  const ids = new Set();
  for (const m of list) {
    for (const k of ['id', 'phase', 'file', 'find', 'replace']) if (m[k] === undefined) throw new Error('mutant ' + m.id + ' lacks ' + k);
    if (ids.has(m.id)) throw new Error('duplicate mutant id ' + m.id);
    ids.add(m.id);
    if (!m.file.startsWith('src/')) throw new Error('mutant ' + m.id + ' must target a file under src/');
    if (m.find === m.replace) throw new Error('mutant ' + m.id + ' does not change anything');
  }
  return list;
}

export async function runMutants({ root = ROOT, phase, mutants, command } = {}) {
  const list = (mutants || loadMutants(root)).filter(m => m.phase <= phase);
  const cmd = command || [process.execPath, 'tools/check.mjs', '--phase', String(phase)];
  const lines = [];
  let killed = 0, bad = 0;
  for (const m of list) {
    const dir = mkdtempSync(join(tmpdir(), 'pc-mutant-'));
    try {
      cpSync(root, dir, { recursive: true, filter: src => !/(^|[\\/])(\.git|node_modules)([\\/]|$)/.test(src) });
      const target = join(dir, m.file);
      if (!existsSync(target)) { lines.push('MUTANT STALE ' + m.id + ' (file missing)'); bad++; continue; }
      const text = readFileSync(target, 'utf8');
      if (!text.includes(m.find)) { lines.push('MUTANT STALE ' + m.id); bad++; continue; }
      writeFileSync(target, text.replace(m.find, () => m.replace));
      if (existsSync(join(dir, 'tools', 'build.mjs')) && existsSync(join(dir, 'dist'))) {
        const built = spawnSync(process.execPath, ['tools/build.mjs'], { cwd: dir, encoding: 'utf8' });
        if (built.status !== 0) { killed++; continue; }
      }
      const r = spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8' });
      if (r.status === 0) { lines.push('SURVIVED ' + m.id); bad++; } else killed++;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return { ok: bad === 0, total: list.length, killed, lines };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--phase');
  const phase = Number(i >= 0 ? process.argv[i + 1] : readFileSync(join(ROOT, 'PHASE'), 'utf8').trim());
  runMutants({ root: ROOT, phase }).then(r => {
    for (const l of r.lines) process.stdout.write(l + '\n');
    process.stdout.write('MUTATE phase=' + phase + ' killed=' + r.killed + '/' + r.total + ' RESULT=' + (r.ok ? 'PASS' : 'FAIL') + '\n');
    process.exit(r.ok ? 0 : 1);
  });
}
