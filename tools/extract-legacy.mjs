import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'legacy', 'index.html');
const TARGET = join(ROOT, 'tests', 'oracle', 'legacy.js');
const EXPORTS = ['FN', 'CONST', 'IDENT', 'RELRE', 'NAMES', 'BUDGET', 'EXP', 'dot', 'viol', 'tok', 'compile', 'prep', 'build', 'linsolve', 'lm', 'grad', 'bfgs', 'auglag', 'polish', 'linear', 'simplex', 'milp', 'solve'];

export function extractLegacy(html) {
  const lines = html.split('\n');
  const first = lines.findIndex(l => l.startsWith('const FN = {'));
  const head = lines.findIndex(l => l.startsWith('const HEAD = {'));
  const spec = lines.findIndex(l => l.startsWith('const SPEC = ['));
  if (first < 0 || head < first || spec < head) throw new Error('legacy engine markers not found');
  let specEnd = spec;
  while (specEnd < lines.length && lines[specEnd] !== '];') specEnd++;
  if (specEnd >= lines.length) throw new Error('legacy SPEC block is not closed');
  const body = [...lines.slice(first, head), ...lines.slice(spec, specEnd + 1)];
  const exported = [...EXPORTS, 'EX as examples', 'SPEC as spec'].join(', ');
  return body.join('\n') + '\nexport { ' + exported + ' };\n';
}

export function readLegacySource() {
  return readFileSync(SOURCE, 'utf8');
}

export function oraclePath() {
  return TARGET;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = extractLegacy(readLegacySource());
  if (process.argv.includes('--check')) {
    const same = existsSync(TARGET) && readFileSync(TARGET, 'utf8') === text;
    process.stdout.write(same ? 'oracle matches legacy/index.html\n' : 'ORACLE DIFFERS from legacy/index.html\n');
    process.exit(same ? 0 : 1);
  }
  if (existsSync(TARGET)) {
    process.stderr.write('tests/oracle/legacy.js already exists; refusing to overwrite (locked file). Use --check.\n');
    process.exit(2);
  }
  writeFileSync(TARGET, text);
  process.stdout.write('wrote ' + TARGET + ' (' + text.length + ' bytes)\n');
}
