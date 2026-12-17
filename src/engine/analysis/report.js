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

function sensitivityOf(M, problem, result) {
  const found = rulePrices(problem, result, { budget: new Budget(WORK) });
  if (!found) return null;
  const plain = /^[A-Za-z_]\w*$/.test(M.obj.label);
  const flip = M.obj.sign < 0 ? -1 : 1;
  const rules = [];
  for (const p of found.prices) {
    const change = Q.toNumber(p.price) * flip;
    if (change === 0) continue;
    const line = M.cons[p.row].line;
    rules.push({
      line,
      row: p.row,
      price: change,
      priceQ: Q.toString(p.price),
      down: Q.toNumber(p.down),
      up: Q.toNumber(p.up),
      range: [p.range[0] === null ? null : Q.toNumber(p.range[0]), p.range[1] === null ? null : Q.toNumber(p.range[1])],
      sentence: 'One more on line ' + (line + 1) + (change > 0 ? ' adds ' : ' removes ') + shown(Math.abs(change)) + (plain ? ' ' + M.obj.label : change > 0 ? ' to the goal' : ' from the goal') + '. Holds from ' + edge(p.range[0], '−∞') + ' to ' + edge(p.range[1], '∞')
    });
  }
  const inputs = rules.length ? inputRanges(M, problem, result, { work: WORK }) : [];
  return rules.length ? { rules, inputs } : null;
}

export function analyse(M, out, proof) {
  try {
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
