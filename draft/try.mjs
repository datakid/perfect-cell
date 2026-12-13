import { createSolveClient } from './worker-client.mjs';
import { solveSheet } from './solve-sheet.mjs';
import { sheetLink, readSheetLink } from './sharing.mjs';

const $ = id => document.getElementById(id);
const form = $('sheet-form'), editor = $('sheet'), status = $('status'), cancel = $('cancel'), results = $('results'), diagnostics = $('diagnostics');
const client = createSolveClient({ startWorker: () => new Worker(new URL('./solve-worker.mjs', import.meta.url), { type: 'module' }), fallback: solveSheet });
const fromLink = readSheetLink(location.hash);
if (fromLink !== null) editor.value = fromLink;
const element = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};
const labels = {
  supremum: 'Least upper bound, not attained.',
  infimum: 'Greatest lower bound, not attained.',
  'global-bound': 'Audited candidate with interval bounds.',
  optimal: 'Exact LP certificate checked against the normalized model.',
  infeasible: 'A contradiction certificate was checked against the normalized model.',
  unbounded: 'An improving ray was checked against the normalized model.',
  'quadratic-candidate': 'A convex quadratic KKT certificate was checked.',
  'root-search': 'Bounded root search returned enclosure information.',
  'integer-candidate': 'Whole-number search returned a candidate.',
  'no-integer-candidate': 'No whole-number candidate found.',
  'parse-error': 'The sheet has errors.',
  unsupported: 'Not supported by this draft.',
  inconclusive: 'The draft could not establish a result.'
};
if (new URLSearchParams(location.search).has('selftest')) {
  const {runCorpus} = await import('../tests/corpus.mjs');
  const {total,failures} = runCorpus();
  status.textContent = `${total-failures.length}/${total} engine checks passed.`;
  for (const failure of failures) diagnostics.append(element('li',JSON.stringify(failure)));
}
let request = 0;
function invalidate(message) {
  request++;
  client.cancel();
  cancel.disabled = true;
  status.textContent = message;
  results.replaceChildren();
  diagnostics.replaceChildren();
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  invalidate('Reading sheet…');
  const id = request;
  cancel.disabled = false;
  try {
    const { value, fallbackReason } = await client.solve(editor.value, { progress: () => { if (id === request) status.textContent = 'Solving…'; } });
    if (id !== request) return;
    status.textContent = labels[value.kind] ?? value.kind;
    const list = document.createElement('dl');
    const pair = (label, answer) => list.append(element('dt', label), element('dd', answer));
    for (const row of value.names ?? []) pair(row.name, row.value ?? 'Not determined by the sheet');
    for (const row of value.definitions ?? []) pair(row.name, row.value ?? 'Not evaluated');
    for (const row of value.displays ?? []) pair(`Line ${row.line + 1}`, row.value ?? 'Not evaluated');
    if (value.goal !== null && value.goal !== undefined) pair('Goal', value.goal);
    if (value.bound != null) pair('Bound',value.bound);
    if (value.gap != null) pair('Absolute gap',value.gap);
    if (value.budget != null) pair('Work limit',value.budget);
    if (value.kind === 'inconclusive' && value.names) status.textContent = 'Partial answer. Optimality was not established.';
    if (value.conflict) pair(value.conflict.irreducible ? 'Conflicting lines' : 'Conflict, possibly redundant',value.conflict.lines.map(i => i+1).join(', '));
    if (value.fix) {
      const {line,before,after} = value.fix;
      const button = element('button',`Apply change to line ${line+1} and solve`);
      button.type = 'button';
      button.addEventListener('click',() => {
        const lines = editor.value.split('\n');
        if (id !== request || lines[line] !== before) return;
        lines[line] = after;
        editor.value = lines.join('\n');
        form.requestSubmit();
      });
      pair('Checked change',`${before} → ${after}`);
      results.append(button);
    }
    for (const row of value.rows ?? []) if (row.price !== null) {
      const effect = row.price === '0' ? 'No goal change' : row.price.startsWith('-') ? `Goal decreases by ${row.price.slice(1)}` : `Goal increases by ${row.price}`;
      pair(`Line ${row.line+1} · per +1 normalized RHS`,`${effect} · valid change [${row.delta[0] ?? '−∞'}, ${row.delta[1] ?? '+∞'}]`);
    }
    if (list.children.length) results.append(list);
    if (value.reason) results.append(element('p', value.reason));
    if (value.kind === 'root-search') {
      results.append(element('p', value.coverageComplete ? 'The search covered the supplied box.' : 'Search incomplete within the supplied box.'));
      if (value.overlap.length) results.append(element('p', 'Some enclosures overlap; the number of distinct roots was not established.'));
      const boxes = document.createElement('ol');
      for (const root of value.roots) boxes.append(element('li', root.map(([a, b], i) => `${value.variables[i]} ∈ [${a}, ${b}]`).join(', ')));
      if (boxes.children.length) results.append(boxes);
      if (value.unresolved.length) results.append(element('p', `Unresolved boxes: ${value.unresolved.length}.`));
    }
    if (value.audit?.ok === false) results.append(element('p', 'The separate float audit did not confirm the reported point.'));
    if (fallbackReason !== null) results.append(element('p', 'The worker did not start; this result used the main-thread fallback.'));
    for (const d of value.diagnostics ?? []) diagnostics.append(element('li', `${d.severity} · line ${d.line + 1}, column ${d.start + 1}: ${d.message} ${d.suggestion ?? ''}`));
  } catch (error) {
    if (id === request && error.name !== 'AbortError') status.textContent = `Could not solve: ${error.message}`;
  } finally {
    if (id === request) cancel.disabled = true;
  }
});
cancel.addEventListener('click', () => invalidate('Canceled.'));
editor.addEventListener('input', () => invalidate('Edited. Solve again to update the result.'));
$('share').addEventListener('click', async () => {
  const link = sheetLink(location.href, editor.value);
  if (!link) { status.textContent = 'The sheet is too long for a link.'; return; }
  try { await navigator.clipboard.writeText(link); status.textContent = 'Link copied.'; }
  catch (error) { status.textContent = 'Clipboard unavailable. The link is shown below.'; results.append(element('p', link)); }
});
