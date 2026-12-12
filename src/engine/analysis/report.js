import { Q } from '../num/rational.js';
import { Budget } from '../budget.js';
import { note } from '../notes.js';
import { explainInfeasible } from './infeasible.js';
import { rulePrices } from './sensitivity.js';

const WORK = 2e6;

const shown = v => String(+v.toPrecision(7));
const edge = (q, none) => (q === null ? none : shown(Q.toNumber(q)));

function names(lines) {
  const one = lines.map(l => l + 1);
  return one.length === 1 ? 'Line ' + one[0] : 'Lines ' + one.slice(0, -1).join(', ') + ' and ' + one[one.length - 1];
}

function involvedOf(M, lines) {
  const used = new Set();
  for (const k of M.cons) if (lines.includes(k.line)) for (const id of k.ids) used.add(id);
  const found = [];
  M.out.forEach((r, line) => {
    if (r && r.k === 'def' && used.has(r.slot) && !lines.includes(line)) found.push(line);
  });
  return found;
}

function conflictOf(M, problem) {
  const found = explainInfeasible(problem, { rows: M.cons.map(k => k.line) }, { budget: new Budget(WORK) });
  return found && found.lines.length ? { lines: found.lines, involved: involvedOf(M, found.lines), fix: null } : null;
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
  return rules.length ? { rules, inputs: [] } : null;
}

export function analyse(M, out, proof) {
  try {
    if (out.status === 'infeasible' && !M.ints.length) {
      const conflict = conflictOf(M, proof.problem);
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
