import { $, esc } from './dom.js';
import { fmt, dayText } from './format.js';
import { lineViews, unitFor } from '../engine/view.js';
import { NO_FIX, UNFIXED_WHY } from '../engine/diagnostics.js';
import { plotHtml } from './plot.js';

const HEAD = {
  empty: ['Empty', 'One statement per line.'],
  calc: ['Nothing to solve', 'Every name has a value and every rule holds. Add “= ?” or a goal.'],
  false: ['Rule fails', 'Nothing is free to move. Failing lines are marked ✗.'],
  ask: ['No free input', 'End the goal with “by changing price”, or write “price = ?”.'],
  free: ['Unconstrained', 'No value or rule pins these names. Add an equation or a goal.'],
  solved: ['Solved', 'Every rule holds.'],
  optimal: ['', 'Rules marked tight are binding.'],
  infeasible: ['No solution', 'No values satisfy every rule. Closest miss shown, broken lines marked ✗.'],
  unbounded: ['Unbounded', 'Nothing limits the goal. Add a bound: “x at most 100” or “x between 0 and 50”.']
};
const STOP = ['Stopped at the budget', 'No answer fit every rule before the budget ran out. Raise the number on the budget line or remove the line.'];
const TRUST = { exact: ['proven exact', 'Exact method.'], enclosed: ['proven enclosed', 'Bounds are proven.'], verified: ['verified', 'Rechecked at these values.'], unproven: ['unproven', 'Local search, not guaranteed.'] };
let vkey;

export function fixHtml(d, M) {
  if (d.fix) {
    const f = d.fix;
    const edits = [f, ...(f.also || [])].map(x => ({ line: x.line, from: x.from, to: x.to, insert: x.insert, old: M.lines[x.line].slice(x.from, x.to) }));
    return '<button class="fix" data-edits="' + esc(JSON.stringify(edits)) + '">' + esc(f.label) + '</button>';
  }
  const why = NO_FIX[d.code] || UNFIXED_WHY[d.code];
  return why ? '<div class="nofix">No automatic fix: ' + esc(why) + '</div>' : '';
}

function fixesHtml(M) {
  const items = M.diagnostics.filter(d => d.severity === 'warning');
  if (!items.length) return '';
  return '<div class="fixes">' + items.map(d => '<div class="fixrow"><span class="fixline">Line ' + (d.line + 1) + ': ' + esc(d.message) + '</span>' + fixHtml(d, M) + '</div>').join('') + '</div>';
}

const withUnit = (M, slot, value) => {
  const u = slot === undefined ? null : unitFor(M, slot, value);
  return u ? fmt(u.shown) + ' ' + esc(u.unit) : fmt(value);
};

const PROVEN = new Set(['exact', 'enclosed']);

const onlySets = M => !!(M.setInts && M.setInts.length && M.ints.every(i => M.setInts.includes(M.unk[i])));

function honest(M, S, notes) {
  let out = notes;
  if (PROVEN.has(S.trust)) out = out.filter(t => t.code !== 'N_STARTS_AGREE' && t.code !== 'N_UNSETTLED');
  if (out.some(t => t.code === 'N_TOL_OVERRIDES_EXACT')) out = out.filter(t => t.code !== 'N_UNIQUE' && t.code !== 'N_MANY');
  const fromSets = onlySets(M);
  if (fromSets) out = out.map(t => (t.code === 'N_WHOLE_PROVEN' ? { ...t, text: t.text.replace('Whole numbers proven', 'Best value in the list proven') } : t.code === 'N_WHOLE_CUT' ? { ...t, text: t.text.replace('A better whole-number answer', 'A better value in the list') } : t));
  return out;
}

const methodLine = S => (S.trust === 'exact' && /^augmented Lagrangian/.test(S.method) ? 'exact check of the optimality conditions (KKT)' : S.method);

const INFO_ORDER = ['I_STRICT_INTEGER', 'I_DATE_READ', 'I_AUTO_FREE', 'I_CYCLE_AS_EQUATION'];

function infoNotes(M) {
  const seen = new Set(), out = [], sets = onlySets(M);
  for (const code of INFO_ORDER) {
    for (const d of M.diagnostics) {
      const text = sets && d.code === 'I_STRICT_INTEGER' ? d.message.replace('on whole numbers', 'on values from a list') : d.message;
      if (d.code === code && !seen.has(text)) {
        seen.add(text);
        out.push(text);
      }
    }
  }
  return out;
}

function markGutter(M, S) {
  const gutter = $('nums');
  if (!S.conflict || gutter.children.length !== M.lines.length) return;
  [...gutter.children].forEach((d, i) => {
    if (S.conflict.lines.includes(i)) d.classList.add('cx');
    else if (S.conflict.involved.includes(i)) d.classList.add('iv');
  });
}

const asFraction = (exact, value, shown) => (exact && shown.startsWith(fmt(value)) ? exact + shown.slice(fmt(value).length) + '<small>≈ ' + fmt(value) + '</small>' : shown);

export function verdict(M, SOL, pv, plot) {
  markGutter(M, SOL);
  const S = SOL, n = M.vis ?? M.unk.length, st = S.status, good = st === 'solved' || st === 'optimal', stop = S.notes.some(x => x.code === 'N_BUDGET_NONE'), H = stop ? STOP : HEAD[st];
  const tr = n && ['solved', 'optimal', 'infeasible', 'unbounded'].includes(st) ? TRUST[S.trust] : null;
  let verdictHtml = '<div class="vh"><span class="bs"><span class="badge ' + (good ? 'g' : (st === 'infeasible' && !stop) || st === 'false' ? 'b' : 'w') + '">' + (st === 'calc' ? 'arithmetic' : stop ? 'stopped' : st) + '</span>' + (tr ? '<span class="badge ' + (S.trust === 'unproven' ? 'w' : 'g') + '">' + tr[0] + '</span>' : '') + '</span><span class="ms">' + (S.ms < 1 ? '<1' : Math.round(S.ms)) + ' ms</span></div><h2>' + (st === 'optimal' ? (S.attained === false ? (M.obj.sign < 0 ? 'Supremum' : 'Infimum') : M.obj.sign < 0 ? 'Maximum' : 'Minimum') : H[0]) + '</h2><p class="sub">' + (st === 'optimal' && !M.cons.length ? '' : H[1] + ' ') + (tr ? tr[1] : '') + '</p>';
  if (st === 'optimal') verdictHtml += '<div class="big"><span>' + esc(M.obj.label) + '</span><b>' + asFraction(S.fq, S.f, fmt(S.f)) + '</b></div>';
  if (st === 'calc') { const i = M.out.map(r => r.k === 'def' || r.k === 'val').lastIndexOf(true); if (i >= 0) { const r = M.out[i]; verdictHtml += '<div class="big"><span>' + (r.k === 'def' ? esc(M.names[r.slot]) : 'line ' + (i + 1)) + '</span><b>' + (lineViews(M, S)[i].date ? dayText(r.k === 'def' ? S.E[r.slot] : r.f(S.E)) : withUnit(M, r.k === 'def' ? r.slot : M.units && M.units.val.has(i) ? M.units.val.get(i) : undefined, r.k === 'def' ? S.E[r.slot] : r.f(S.E))) + '</b></div>'; } }
  if (n && st !== 'ask' && !stop) verdictHtml += '<ul class="ans">' + M.unk.slice(0, Math.min(14, n)).map((s, i) => '<li><button class="arow' + (i === Math.min(pv, n - 1) && n > 1 && st !== 'free' ? ' on' : '') + '" data-v="' + i + '"><span>' + esc(M.names[s]) + '</span><b>' + (st === 'free' ? '?' : (good ? '' : '≈ ') + asFraction(S.xq && S.xq[i], S.x[i], withUnit(M, s, S.x[i]))) + (S.ranges && !S.unique ? '<small>' + fmt(S.ranges[i][0]) + ' to ' + fmt(S.ranges[i][1]) + '</small>' : '') + '</b></button></li>').join('') + '</ul>';
  if (S.alts.length) verdictHtml += '<div class="alts"><span class="cap">Also works</span>' + S.alts.map(a => '<span class="chip2">' + M.unk.slice(0, n).map((s, i) => esc(M.names[s]) + ' = ' + fmt(a.x[i])).join(', ') + '</span>').join('') + '</div>';
  if (!stop) verdictHtml += plotHtml(plot, M);
  if (S.sensitivity) verdictHtml += '<div class="worth"><span class="cap">What a rule is worth</span><ul class="notes">' + S.sensitivity.rules.map(r => '<li>' + esc(r.sentence) + '</li>').join('') + '</ul>' + (S.sensitivity.inputs.length ? '<span class="cap">How far an input can move, about</span><ul class="notes">' + S.sensitivity.inputs.map(r => '<li>' + esc(r.sentence) + '</li>').join('') + '</ul>' : '') + '</div>';
  const notes = honest(M, S, [...S.notes, ...infoNotes(M).map(text => ({ text }))]);
  if (notes.length) verdictHtml += '<ul class="notes">' + notes.map(t => '<li' + (t.code === 'N_CONFLICT' ? ' class="why"' : '') + '>' + esc(t.text === undefined ? t : t.text) + '</li>').join('') + '</ul>';
  if (S.conflict && S.conflict.fix) {
    const f = S.conflict.fix;
    verdictHtml += '<button class="fix" data-edits="' + esc(JSON.stringify([{ line: f.line, from: f.from, to: f.to, insert: f.insert, old: M.lines[f.line].slice(f.from, f.to) }])) + '">Try it: ' + esc(f.label) + '</button>';
  }
  verdictHtml += fixesHtml(M);
  const userRules = M.cons.filter(c => !c.gen).length;
  if (S.method) verdictHtml += '<div class="stat">' + n + ' unknown' + (n === 1 ? '' : 's') + ' · ' + userRules + ' rule' + (userRules === 1 ? '' : 's') + ' · ' + S.runs + ' run' + (S.runs === 1 ? '' : 's') + ' · miss ' + S.resid.toExponential(1) + '<br>' + methodLine(S) + '</div>';
  const vb = $('vbody'), key = st + [S.f, ...S.E].map(fmt);
  vb.classList.toggle('tick', key !== vkey); vkey = key; vb.innerHTML = verdictHtml; vb.dataset.t = tr ? S.trust : '';
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const b = e.target.closest ? e.target.closest('button.fix') : null;
    if (!b) return;
    const ed = $('ed'), lines = ed.value.split('\n'), edits = JSON.parse(b.dataset.edits);
    if (edits.some(x => lines[x.line] === undefined || lines[x.line].slice(x.from, x.to) !== x.old)) return;
    edits.sort((u, v) => v.line - u.line || v.from - u.from).forEach(x => { lines[x.line] = lines[x.line].slice(0, x.from) + x.insert + lines[x.line].slice(x.to); });
    ed.value = lines.join('\n');
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
