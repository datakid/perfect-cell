import { spawnSync } from 'node:child_process';

const core = new Set(['main', 'trunk', 'manager', 'astra', 'gpt-6.2-sol-draft', 'sonnet-1', 'sonnet-1-wip-roots', 'sonnet-3', 'sonnet-4', 'sonnet-a']);
const args = process.argv.slice(2);
const forTarget = args.includes('--for') ? args[args.indexOf('--for') + 1] : null;

const git = (...a) => spawnSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 26 });
git('fetch', '-q', 'origin');

const branches = git('for-each-ref', '--format=%(refname:short)|%(committerdate:relative)|%(objectname:short)|%(subject)', 'refs/remotes/origin').stdout
  .split('\n').filter(Boolean).map(l => l.split('|'))
  .map(([ref, age, sha, subject]) => ({ name: ref.replace(/^origin\//, ''), age, sha, subject }))
  .filter(b => b.name !== 'HEAD' && b.name !== 'origin' && !core.has(b.name));

const read = (b, p) => { const r = git('show', `origin/${b}:${p}`); return r.status === 0 ? r.stdout : null; };

const swarms = branches.map(b => {
  const text = read(b.name, `docs/swarm/${b.name}.md`) ?? read(b.name, `docs/coordination/${b.name}.md`) ?? '';
  const pick = key => text.split('\n').filter(l => l.startsWith(key)).map(l => l.slice(key.length).trim());
  const last = key => { const v = pick(key); return v.length ? v[v.length - 1] : null; };
  const fors = text.split('\n').filter(l => /^> FOR /.test(l) || /^> TO /.test(l));
  return { ...b, target: last('TARGET:'), claims: pick('CLAIM:'), done: pick('DONE:'), state: last('STATE:'), fors, observe: pick('OBSERVE:'), hasClaimFile: read(b.name, `docs/swarm/${b.name}.md`) !== null };
});

const observed = {};
for (const s of swarms) for (const o of s.observe) { const m = o.match(/^(\S+) TARGET: (\S+)(.*)$/); if (m) observed[m[1]] = { target: m[2], note: m[3].trim() }; }
for (const s of swarms) if (!s.target && observed[s.name]) { s.target = observed[s.name].target; s.observedNote = observed[s.name].note; }

const mine = forTarget ? swarms.filter(s => s.target === forTarget) : swarms;
for (const s of mine) {
  console.log(`${s.name} @ ${s.sha} (${s.age})`);
  console.log(`  TARGET: ${s.target ?? 'none declared'}${s.hasClaimFile ? '' : '  (no docs/swarm claim file)'}${s.observedNote ? '  observed: ' + s.observedNote : ''}`);
  for (const c of s.claims) console.log(`  CLAIM: ${c}`);
  for (const d of s.done) console.log(`  DONE: ${d}`);
  if (s.state) console.log(`  STATE: ${s.state}`);
  if (forTarget) for (const f of s.fors.filter(l => l.includes(forTarget))) console.log('  ' + f.slice(0, 300));
}

if (!forTarget) {
  const taken = new Set(swarms.map(s => s.target).filter(Boolean));
  const free = ['sonnet-1', 'sonnet-3', 'sonnet-4', 'sonnet-a'].filter(t => !taken.has(t));
  console.log(`TARGETS taken: ${[...taken].join(', ') || 'none'}`);
  console.log(`TARGETS free: ${free.join(', ') || 'none'}`);
}
