import { spawnSync } from 'node:child_process';

const me = process.argv[2];
const all = process.argv.includes('--all');
const branches = ['sonnet-1', 'sonnet-3', 'sonnet-a', 'sonnet-4'];
const helpers = ['sonnet-b', 'claude-helper', 'claude-stress', 'boiler-s3'];
if (!me || !(branches.includes(me) || helpers.includes(me) || me === 'manager')) {
  console.error('usage: node inbox.mjs <sonnet-1|sonnet-3|sonnet-a|sonnet-4|sonnet-b|claude-helper|claude-stress|boiler-s3|manager> [--all]');
  process.exit(2);
}

spawnSync('git', ['fetch', '-q', 'origin']);
const show = spec => {
  const r = spawnSync('git', ['show', spec], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return r.status === 0 ? r.stdout : '';
};

const sources = branches.map(b => [b, show('origin/' + b + ':docs/coordination/' + b + '.md')]);
for (const h of helpers) for (const f of ['docs/swarm/' + h + '.md', 'docs/coordination/' + h + '.md']) sources.push([h, show('origin/' + h + ':' + f)]);
sources.push(['manager', show('origin/manager:docs/coordination/manager-msgs.md')]);

const asks = [];
const answered = new Set();
for (const [from, text] of sources) {
  for (const line of text.split('\n')) {
    let m = line.match(/^> TO (\S+) #(\S+): (.*)$/);
    if (m) asks.push({ from, to: m[1], id: m[2], text: m[3] });
    m = line.match(/^> RE #(\S+): (.*)$/);
    if (m) answered.add(m[1]);
  }
}

const open = asks.filter(a => !answered.has(a.id) && (all || a.to === me));
for (const a of open) console.log('OPEN #' + a.id + ' from ' + a.from + ' to ' + a.to + ': ' + a.text);
console.log('INBOX ' + me + ' open=' + open.length);
