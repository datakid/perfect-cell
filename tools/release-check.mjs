import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PREFIX = 'release-check/';

const escape = s => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

export const verdictLines = text => text.split('\n').filter(l => /^(FAIL |REVIEW |COMPARE |NEW |FUZZ |open )/.test(l));

export const annotations = lines => lines
  .filter(l => /^(FAIL |REVIEW |COMPARE |NEW )/.test(l))
  .map(l => (l.startsWith('FAIL ') || /RESULT=FAIL/.test(l) || l.startsWith('NEW ') ? '::error::' : '::notice::') + escape(l));

export const webUrl = (remote, branch) => {
  const m = /github\.com[:/]([^/]+\/[^/]+?)(\.git)?\/?$/.exec(remote);
  return m ? 'https://github.com/' + m[1] + '/actions?query=' + encodeURIComponent('branch:' + PREFIX + branch) : '';
};

const git = (...argv) => {
  const r = spawnSync('git', argv, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('git ' + argv[0] + ': ' + r.stderr.trim());
  return r.stdout.trim();
};

const review = script => {
  const log = path.resolve(process.cwd(), '..', 'release-check.log');
  let status = 3, out = '';
  for (let i = 0; i < 60 && status === 3; i++) {
    const r = spawnSync('node', [script, '--release'], { encoding: 'utf8', maxBuffer: 1 << 28 });
    status = r.status ?? 1;
    out = r.stdout + r.stderr;
    fs.appendFileSync(log, out);
    process.stdout.write(out);
  }
  const lines = verdictLines(out);
  for (const a of annotations(lines)) console.log(a);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '## Release check: ' + (status === 0 ? 'PASS' : 'FAIL') + '\n\n```\n' + lines.join('\n') + '\n```\n');
  }
  return status;
};

const start = branch => {
  git('fetch', '-q', 'origin');
  const target = git('rev-parse', '--short', 'origin/' + branch);
  git('cat-file', '-e', 'HEAD:.github/workflows/release-check.yml');
  const commit = git('commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'release check of ' + branch + ' at ' + target + ', ' + new Date().toISOString());
  git('push', '-q', '-f', 'origin', commit + ':refs/heads/' + PREFIX + branch);
  console.log('checking ' + branch + ' at ' + target + '\n' + webUrl(git('remote', 'get-url', 'origin'), branch));
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [first, second] = process.argv.slice(2);
  if (first === '--run' && second) process.exit(review(path.resolve(second)));
  else if (first && !first.startsWith('-')) start(first);
  else {
    console.log('usage: node tools/release-check.mjs <branch>');
    process.exit(2);
  }
}
