import fs from 'node:fs';
import { bank } from './bank.mjs';

const [origFile, ...branchArgs] = process.argv.slice(2);
const orig = JSON.parse(fs.readFileSync(origFile, 'utf8'));
const branches = branchArgs.map(a => { const [name, file] = a.split('='); return { name, res: JSON.parse(fs.readFileSync(file, 'utf8')) }; });

const strength = t => (/^(exact|enclosed|proven)$/.test(t || '') ? 2 : t === 'verified' ? 1 : 0);
const close = (a, b, tol) => Math.abs(a - b) <= tol * (1 + Math.abs(b));
const sameValues = (a, b) => {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => k in b && close(a[k], b[k], 1e-9));
};

const verdict = (spec, r, o) => {
  if (!r) return 'NORUN';
  if (r.threw) return 'THREW';
  const e = spec.expect, high = strength(r.trust) >= 1;
  if (e.status === 'sameAsOriginal') {
    if (!o || o.threw) return 'NOORIG';
    return r.status === o.status && sameValues(r.values, o.values) ? 'PASS' : 'CHANGED';
  }
  if (e.code) return r.codes.includes(e.code) ? 'PASS' : 'NOCODE';
  if (e.status === 'any') {
    for (const [k, v] of Object.entries(e.values || {})) if (!(k in r.values) || !close(r.values[k], v, 1e-6)) return 'WRONG';
    return 'PASS';
  }
  const exactTask = spec.task === 'L1b' || spec.task === 'L2';
  const low = (o && !o.threw && strength(o.trust) > strength(r.trust)) ? 'WEAKER' : 'UNPROVEN';
  if (e.status === 'infeasible') return r.status !== 'infeasible' ? (high ? 'WRONG-HIGH' : 'WRONG') : exactTask && strength(r.trust) < 2 ? low : 'PASS';
  if (e.status === 'unbounded') return r.status === 'unbounded' ? 'PASS' : high ? 'WRONG-HIGH' : 'WRONG';
  if (r.status !== 'optimal') return high ? 'WRONGSTATUS-HIGH' : 'WRONGSTATUS';
  if (spec.check && !spec.check(r.values)) return high ? 'BREAKS-RULE-HIGH' : 'BREAKS-RULE';
  if (e.status === 'feasible') return 'PASS';
  const tol = e.tolF || 1e-6;
  if (!close(r.f, e.f, tol)) return high ? 'WRONG-HIGH' : 'MISS';
  if (e.argx !== undefined && e.argx !== null && r.values.x !== undefined && Math.abs(r.values.x - e.argx) > 1e-4 * (1 + Math.abs(e.argx)) && e.family === 'clean-value') return 'UNCLEAN';
  if (exactTask && strength(r.trust) < 2) return low;
  if (o && !o.threw && strength(o.trust) > strength(r.trust) && o.status === 'optimal' && close(o.f, e.f, tol)) return 'WEAKER';
  return 'PASS';
};

const specs = bank().filter(s => s.id in (branches[0]?.res || {}) || s.id in orig);
const tasks = [...new Set(specs.map(s => s.task))];
const lines = [];
const slow = (r, o) => r && o && !r.threw && !o.threw && r.ms > 1.25 * o.ms + 100;

for (const task of tasks) {
  lines.push(`### ${task}`);
  lines.push(['sheets', 'original', ...branches.map(b => b.name)].join(' | '));
  const ts = specs.filter(s => s.task === task);
  const tally = who => {
    const c = {};
    for (const s of ts) {
      const r = who === 'orig' ? orig[s.id] : branches.find(b => b.name === who).res[s.id];
      if (!r) continue;
      const v = verdict(s, r, orig[s.id]);
      c[v] = (c[v] || 0) + 1;
      if (who !== 'orig' && slow(r, orig[s.id])) c.SLOW = (c.SLOW || 0) + 1;
    }
    return Object.entries(c).map(([k, n]) => `${k}:${n}`).join(' ');
  };
  lines.push([ts.length, tally('orig'), ...branches.map(b => tally(b.name))].join(' | '));
  lines.push('');
}

const detail = [];
for (const s of specs) {
  const row = [s.id, s.family];
  let any = false;
  const ov = verdict(s, orig[s.id], orig[s.id]);
  row.push('orig=' + ov);
  for (const b of branches) {
    const r = b.res[s.id];
    const v = verdict(s, r, orig[s.id]);
    if (v !== 'PASS') any = true;
    if (slow(r, orig[s.id])) any = true;
    const show = r ? (r.threw ? 'threw' : `${r.status}/${r.trust} f=${r.f === null ? '' : Number(r.f).toPrecision(8)} ${r.ms}ms`) : '-';
    row.push(`${b.name}=${v}${slow(r, orig[s.id]) ? '+SLOW' : ''} [${show}]`);
  }
  if (any) detail.push(row.join(' | '));
}
console.log(lines.join('\n'));
console.log('### non-pass details');
console.log(detail.join('\n'));
