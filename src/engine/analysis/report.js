import { Q } from '../num/rational.js';
import { Budget } from '../budget.js';
import { note } from '../notes.js';
import { conflictOf } from './infeasible.js';
import { rulePrices, inputRanges } from './sensitivity.js';

const WORK = 2e6;

const shown = v => String(+v.toPrecision(7));
const edge = (q, none) => (q === null ? none : shown(Q.toNumber(q)));

function names(lines) {
  const one = lines.map(l => l + 1);
  return one.length === 1 ? 'Line ' + one[0] : 'Lines ' + one.slice(0, -1).join(', ') + ' and ' + one[one.length - 1];
}

function conflictText(c) {
  const who = names(c.lines);
  const from = c.involved.length ? names(c.involved).toLowerCase() : '';
  if (c.lines.length === 1) return c.involved.length ? who + ' cannot hold with the values from ' + from + '. Change one of them.' : who + ' cannot hold on its own. Change or remove it.';
  return who + ' cannot all hold together' + (c.involved.length ? ', using the values from ' + from : '') + '. Change or remove one of them.';
}

function asWritten(M, rule, p) {
  const left = M.affineExact(rule.la), right = M.affineExact(rule.ra);
  const bare = side => [...side.coef.values()].every(Q.isZero);
  const [low, high] = p.range;
  const along = (v, f) => (v === null ? null : f(v));
  if (bare(left) && !bare(right)) {
    const mirror = v => Q.sub(right.c0, v);
    return { price: Q.neg(p.price), down: Q.neg(p.up), up: Q.neg(p.down), range: [along(high, mirror), along(low, mirror)] };
  }
  const shift = v => Q.add(v, left.c0);
  return { price: p.price, down: p.down, up: p.up, range: [along(low, shift), along(high, shift)] };
}

function limitName(M, row) {
  const rule = M.cons[row];
  const where = 'line ' + (rule.line + 1);
  if (M.cons.filter(c => c.line === rule.line).length < 2) return where;
  const number = [rule.la, rule.ra].map(side => M.affineExact(side)).find(a => a && a.coef.size === 0);
  return number ? 'the ' + shown(Q.toNumber(number.c0)) + ' on ' + where : where;
}

function sensitivityOf(M, problem, result) {
  const found = rulePrices(problem, result, { budget: new Budget(WORK) });
  if (!found) return null;
  const plain = /^[A-Za-z_]\w*$/.test(M.obj.label);
  const flip = M.obj.sign < 0 ? -1 : 1;
  const rules = [];
  for (const p of found.prices) {
    const written = asWritten(M, M.cons[p.row], p);
    const change = Q.toNumber(written.price) * flip;
    if (change === 0) continue;
    const line = M.cons[p.row].line;
    rules.push({
      line,
      row: p.row,
      price: change,
      priceQ: Q.toString(written.price),
      down: Q.toNumber(written.down),
      up: Q.toNumber(written.up),
      range: written.range.map(q => (q === null ? null : Q.toNumber(q))),
      sentence: 'One more on ' + limitName(M, p.row) + (change > 0 ? ' adds ' : ' removes ') + shown(Math.abs(change)) + (plain ? ' ' + M.obj.label : change > 0 ? ' to the goal' : ' from the goal') + '. Holds from ' + edge(written.range[0], '−∞') + ' to ' + edge(written.range[1], '∞')
    });
  }
  const inputs = rules.length ? inputRanges(M, problem, result, { work: WORK }) : [];
  return rules.length ? { rules, inputs } : null;
}

const LONGEST = 1000000n;

function fraction(q) {
  let rest = q.d;
  while (rest % 2n === 0n) rest /= 2n;
  while (rest % 5n === 0n) rest /= 5n;
  const top = q.n < 0n ? -q.n : q.n;
  if (rest === 1n || q.d > LONGEST || top > LONGEST * LONGEST) return null;
  return (q.n < 0n ? '−' : '') + top + '/' + q.d;
}

function exactText(M, out, proof) {
  const exact = proof && proof.result && proof.result.x;
  if (out.trust !== 'exact' || !exact || (out.status !== 'optimal' && out.status !== 'solved') || exact.length !== out.x.length) return;
  if (!exact.every((q, i) => Math.abs(Q.toNumber(q) - out.x[i]) <= 1e-9 * Math.max(1, Math.abs(out.x[i])))) return;
  const parts = exact.map(fraction);
  if (parts.some(Boolean)) out.xq = parts;
  if (!M.obj) return;
  const goal = M.affineExact(M.obj.ast);
  let total = goal.c0;
  for (const [slot, c] of goal.coef) {
    if (Q.isZero(c)) continue;
    const i = M.unk.indexOf(slot);
    if (i < 0) return;
    total = Q.add(total, Q.mul(c, exact[i]));
  }
  out.fq = fraction(total);
}

export function analyse(M, out, proof) {
  try {
    exactText(M, out, proof);
    if (out.status === 'infeasible' && !M.ints.length) {
      const big = proof.problem.n * proof.problem.rows.length > 2500;
      const conflict = conflictOf(M, { budget: new Budget(big ? WORK / 50 : WORK) });
      if (!conflict) return;
      out.conflict = conflict;
      out.notes.push(note('N_CONFLICT', conflictText(conflict)));
    } else if (out.status === 'optimal' && out.trust === 'exact' && M.obj && proof.result && proof.result.status === 'optimal' && proof.certificate && proof.certificate.kind === 'lp-optimal') {
      out.sensitivity = sensitivityOf(M, proof.problem, proof.result);
    }
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
  }
}
