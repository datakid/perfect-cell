import { engineAdapter, evaluateCase } from '../data/judge.js';

export const FILES = ['adv', 'draft', 'inf', 'lp', 'lpd', 'milp', 'nlp', 'qp', 'root', 'sens', 'sonnet-1', 'sonnet-3', 'sonnet-4', 'sonnet-a', 'trap', 'words'];

const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const pause = () => new Promise(done => setTimeout(done, 0));
const reportHtml = (done, total, failures) => '<header class="sh"><div><h3>Self-test</h3><p class="sub">' + (total ? done - failures.length + ' passed · ' + failures.length + ' failed · ' + done + ' of ' + total : 'Loading sheets') + '</p></div><form method="dialog"><button class="btn">Close</button></form><i style="--p:' + (total ? 100 * done / total : 0) + '%"></i></header><ol>' + failures.map(f => '<li><em class="badge w">failed</em><div><b>' + esc(f.id) + '</b>' + esc(f.why) + '</div></li>').join('') + '</ol>';

export function selftest(engine) {
  return run(engine);
}

async function run(engine) {
  const dialog = document.getElementById('spec'), body = document.getElementById('specBody'), keptHtml = body.innerHTML, failures = [];
  let done = 0, total = 0;
  const draw = () => {
    body.innerHTML = reportHtml(done, total, failures);
  };
  dialog.addEventListener('close', () => { body.innerHTML = keptHtml; }, { once: true });
  draw();
  dialog.showModal();
  let cases, value;
  try {
    ({ value } = await import('../../tests/reference/hp.mjs'));
    cases = (await Promise.all(FILES.map(async f => (await fetch(new URL('../../tests/corpus/' + f + '.json', import.meta.url))).json()))).flat();
  } catch {
    body.querySelector('.sub').textContent = 'The test sheets could not be loaded';
    return;
  }
  total = cases.length;
  const adapter = engineAdapter(engine);
  for (const c of cases) {
    let verdict;
    try {
      verdict = evaluateCase(c, adapter.run(c.sheet), value);
    } catch (e) {
      verdict = { pass: false, reasons: ['threw: ' + e.message] };
    }
    done++;
    if (!verdict.pass && !(c.severity === 'warn' && verdict.trustOnly)) failures.push({ id: c.id, why: verdict.reasons.join('; ') });
    if (done % 5 === 0 || done === total) {
      if (!dialog.open) return;
      draw();
      await pause();
    }
  }
  return { total, failed: failures.length };
}
