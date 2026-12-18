import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BASELINE = '5960d9f';
const LIMIT = 280;
const COST = { gate: 100, compare: 180, browser: 190, truth: 110 };
const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.cwd();
const args = process.argv.slice(2);
const release = args.includes('--release');
const quick = args.includes('--truth-only');
const task = args.includes('--task') ? args[args.indexOf('--task') + 1] : null;
const truth = JSON.parse(fs.readFileSync(path.join(here, 'truth.json'), 'utf8'));
const known = new Set([...truth.cases.map(c => c.task), ...Object.values(truth.unreached), truth.corpus.task]);
if (task && !known.has(task)) {
  console.error('unknown task ' + task + ', known: ' + [...known].sort().join(' '));
  process.exit(2);
}

const run = (cmd, argv) => spawnSync(cmd, argv, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
const git = (...argv) => run('git', argv).stdout.trim();
const tail = (r, n) => (r.stdout + r.stderr).trim().split('\n').slice(-n).join('\n');

const build = run('node', ['tools/build.mjs']);
if (build.status !== 0) { console.log(tail(build, 12)); console.log('REVIEW build=FAIL RESULT=FAIL'); process.exit(1); }

const sources = [];
const walk = d => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) e.isDirectory() ? walk(d + '/' + e.name) : e.name.endsWith('.js') && sources.push(d + '/' + e.name); };
walk('src');
const seen = new Set();
const visit = f => {
  if (seen.has(f) || !fs.existsSync(path.join(root, f))) return;
  seen.add(f);
  for (const m of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.[^'"]+)['"]/g)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])));
};
visit('src/main.js');
visit('src/worker.js');
const dead = sources.filter(f => !seen.has(f));
const owed = owner => owner === task || truth.closed.includes(owner) || release;

const golden = {};
for (const part of fs.readFileSync(path.join(root, 'tests/golden/sheets.txt'), 'utf8').split(/^=== /m).slice(1)) {
  const i = part.indexOf('\n');
  golden[part.slice(0, i).trim()] = part.slice(i + 1).replace(/\n$/, '');
}
const corpus = [];
for (const f of fs.readdirSync(path.join(root, 'tests/corpus'))) {
  if (!f.endsWith('.json')) continue;
  for (const c of [].concat(JSON.parse(fs.readFileSync(path.join(root, 'tests/corpus', f), 'utf8')))) if (c.id && c.sheet) { corpus.push(c); golden[c.id] ??= c.sheet; }
}

const generate = ({ n, m, decimal }) => {
  const k = (v, s) => decimal ? (v * s).toFixed(2) : String(v);
  const lines = [];
  for (let i = 0; i < n; i++) lines.push('a' + i + ' >= 0');
  for (let i = 0; i < m; i++) {
    const terms = [];
    for (let j = i % n; j < Math.min(n, i % n + 8); j++) terms.push(k((i * 7 + j * 3) % 11 + 1, 1.13) + ' a' + j);
    lines.push(terms.join(' + ') + ' <= ' + (100 + i) + (decimal ? '.5' : ''));
  }
  lines.push('maximize ' + Array.from({ length: n }, (_, j) => k((j * 5) % 9 + 1, 0.91) + ' a' + j).join(' + '));
  return lines.join('\n');
};

async function screenStage() {
  let pw;
  for (const base of [root, '/opt/npm-tools/node_modules']) {
    try { pw = createRequire(path.join(base, 'x.js'))('playwright'); break; } catch {}
  }
  if (!pw) return { failures: ['playwright not found'], lines: [], cases: [] };
  const failures = [];
  const original = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pc-truth-')), 'original.html');
  fs.writeFileSync(original, execFileSync('git', ['show', BASELINE + ':index.html'], { cwd: root, maxBuffer: 1 << 24 }));
  const browser = await pw.chromium.launch();
  const open = async file => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    page.on('pageerror', e => failures.push('PAGEERROR ' + e.message));
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(700);
    return page;
  };
  const solve = (page, text) => page.evaluate(s => new Promise(done => {
    const ed = document.querySelector('#ed'), start = performance.now(), n = document.querySelector('#notice');
    n.hidden = true;
    n.textContent = '';
    ed.value = s;
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    const tick = () => {
      const res = document.querySelector('#res'), notice = document.querySelector('#notice');
      if (notice.hidden ? !res.classList.contains('stale') : !notice.innerText.startsWith('Still')) return done(performance.now() - start);
      if (performance.now() - start > 60000) return done(1e9);
      setTimeout(tick, 5);
    };
    setTimeout(tick, 0);
  }), text);
  const settle = page => page.evaluate(() => new Promise(done => {
    const start = performance.now();
    const tick = () => {
      const res = document.querySelector('#res'), notice = document.querySelector('#notice');
      if ((notice.hidden ? !res.classList.contains('stale') : !notice.innerText.startsWith('Still')) || performance.now() - start > 30000) return done();
      setTimeout(tick, 5);
    };
    setTimeout(tick, 300);
  }));
  const screen = page => page.evaluate(() => {
    const all = q => [...document.querySelectorAll(q)].map(e => e.innerText.trim().replace(/\s+/g, ' ')).filter(Boolean).join('|');
    const notice = document.querySelector('#notice');
    return {
      badge: all('#vbody .badge'), goal: all('#vbody .big'), answers: all('#vbody .big, #vbody .ans li'), rows: all('#res > *'),
      text: document.querySelector('#vbody').innerText.replace(/\s+/g, ' '), notice: notice.hidden ? '' : notice.innerText.trim(),
    };
  });
  const answer = async (page, text, times) => {
    const ms = [];
    for (let i = 0; i < times; i++) { await solve(page, 'a = 1'); ms.push(await solve(page, text)); }
    ms.sort((a, b) => a - b);
    return { ms: ms[ms.length >> 1], view: await screen(page) };
  };
  const rank = badge => /\bproven/.test(badge) ? 3 : /verified/.test(badge) ? 2 : /unproven/.test(badge) ? 1 : 0;
  const a = await open(original), b = await open(path.join(root, 'dist/perfect-cell.html'));
  const cases = [];
  const only = quick && task ? truth.cases.filter(c => c.task === task || truth.closed.includes(c.task)) : truth.cases;
  for (const c of only) {
    const body = c.sheet ?? (c.gen ? generate(c.gen) : golden[c.golden]);
    const text = body === undefined ? undefined : (c.prefix ?? '') + body;
    if (text === undefined) { failures.push('TRUTH ' + c.id + ' sheet not found'); continue; }
    const times = c.fast ? 3 : 1;
    const y = await answer(b, text, times), why = [];
    let v = y.view;
    if (c.click) {
      if (await b.$('button.fix')) { await b.click('button.fix'); await settle(b); v = await screen(b); } else why.push('no fix button on the page');
    }
    const has = (re, s) => new RegExp(re).test(s);
    if (c.badge && !has(c.badge, v.badge)) why.push('badge "' + v.badge + '" must match ' + c.badge);
    if (c.answers && !has(c.answers, v.answers) && !(c.orRows && has(c.orRows, v.rows))) why.push('answers "' + v.answers.slice(0, 80) + '" must match ' + c.answers);
    if (c.value) {
      const m = v.answers.match(new RegExp('(?:^|\\|)' + c.value.name + ' (?:≈ )?(−?[\\d,.]+(?:e[+−-]?\\d+)?)'));
      const num = m ? Number(m[1].replace(/,/g, '').replace(/−/g, '-')) : NaN;
      if (!(num > c.value.gt)) why.push(c.value.name + ' shows ' + (m ? m[1] : 'nothing') + ', must be > ' + c.value.gt);
    }
    if (c.notRows && has(c.notRows, v.rows)) why.push('rows "' + v.rows.slice(0, 80) + '" must not match ' + c.notRows);
    if (c.text && !v.text.includes(c.text)) why.push('verdict must say "' + c.text + '"');
    if (c.textMatch && !has(c.textMatch, v.text)) why.push('verdict must match ' + c.textMatch);
    if (c.anywhere && !has(c.anywhere, [v.text, v.rows, v.notice].join(' '))) why.push('page must show ' + c.anywhere);
    if (c.notText && has(c.notText, v.text)) why.push('verdict must not match ' + c.notText);
    if (c.notBoth && c.notBoth.every(s => v.text.includes(s))) why.push('verdict says both "' + c.notBoth.join('" and "') + '"');
    if (c.notice && !has(c.notice, v.notice)) why.push('notice "' + v.notice.slice(0, 60) + '" must match ' + c.notice);
    if (c.asStrong || c.fast) {
      const x = await answer(a, text, times);
      if (c.asStrong && rank(v.badge) < rank(x.view.badge)) why.push('original says "' + x.view.badge + '", build says "' + v.badge + '"');
      if (c.asStrong && x.view.goal !== v.goal) why.push('goal value differs from the original');
      if (c.fast && y.ms > Math.max(x.ms * 1.25, x.ms + 100)) why.push('original ' + Math.round(x.ms) + ' ms, build ' + Math.round(y.ms) + ' ms');
    }
    cases.push({ id: c.id, task: c.task, why: why.join('; ') });
  }
  await browser.close();
  return { failures, lines: [], cases };
}

const stages = {
  gate: () => {
    const g = run('node', ['tools/check.mjs', '--phase', fs.readFileSync(path.join(root, 'PHASE'), 'utf8').trim()]);
    return { status: g.status === 0 ? 'ok' : 'FAIL', failures: g.status === 0 ? [] : ['gate'], lines: [tail(g, 12)] };
  },
  compare: () => {
    const left = Math.max(60, LIMIT - (Date.now() - started) / 1000 - 40);
    const c = spawnSync('node', [path.join(here, 'compare.mjs'), ...(release ? ['--release'] : [])], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, COMPARE_BUDGET_MS: String(Math.round(left * 1000)), ...(state.retried.compare ? { COMPARE_RETIME: '1' } : {}) } });
    if (c.status === 3) return { status: 'partial', partial: true, failures: [], lines: [tail(c, 3)] };
    return { status: c.status === 0 ? 'ok' : 'FAIL', failures: c.status === 0 ? [] : ['compare'], lines: [tail(c, 40)] };
  },
  browser: () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-browser-'));
    const url = p => JSON.stringify(pathToFileURL(path.join(root, p)).href);
    const once = file => {
      const runner = path.join(dir, file);
      fs.writeFileSync(runner, 'import { run } from ' + url('tests/lib/t.mjs') + ';\nawait import(' + url('tests/browser/' + file) + ');\n' +
        'const r = await run();\nfor (const f of r.failures) console.log("BROWSER " + f.name + ": " + f.message.split("\\n")[0]);\nconsole.log("count " + r.pass + " " + r.fail);\nprocess.exit(r.fail ? 1 : 0);\n');
      const out = run('node', [runner]);
      const m = out.stdout.match(/count (\d+) (\d+)/);
      return { ok: out.status === 0 && !!m, pass: m ? Number(m[1]) : 0, fail: m ? Number(m[2]) : 1, lines: out.stdout.split('\n').filter(l => l.startsWith('BROWSER ')), error: m ? '' : tail(out, 6) };
    };
    let pass = 0, fail = 0;
    const lines = [];
    for (const file of fs.readdirSync(path.join(root, 'tests/browser')).filter(f => f.endsWith('.test.mjs')).sort()) {
      let r = once(file);
      if (!r.ok) r = once(file);
      pass += r.pass;
      fail += r.fail;
      lines.push(...r.lines, ...(r.error ? [r.error] : []));
    }
    return { status: pass + '/' + (pass + fail), failures: fail ? ['browser'] : [], lines };
  },
  truth: screenStage,
};

const key = createHash('sha256').update([
  git('rev-parse', 'HEAD'), git('diff', 'HEAD', '--', '.', ':!tests/ratchet.json'), git('ls-files', '--others', '--exclude-standard'),
  fs.readFileSync(path.join(root, 'dist/perfect-cell.html'), 'utf8'), fs.readFileSync(path.join(here, 'truth.json'), 'utf8'),
  fs.readFileSync(path.join(here, 'accepted.json'), 'utf8'), fs.readFileSync(fileURLToPath(import.meta.url), 'utf8'), task, release, quick,
].join('\0')).digest('hex');
const stateFile = path.join(os.tmpdir(), 'pc-review-' + (task ?? 'all') + (quick ? '-quick' : '') + (release ? '-release' : '') + '.json');
let state = { key, done: {}, retried: {} };
try { const old = JSON.parse(fs.readFileSync(stateFile, 'utf8')); if (old.key === key) state = old; } catch {}

const wanted = quick ? ['truth'] : ['gate', 'compare', 'browser', 'truth'];
const started = Date.now();
let ran = 0;
for (const name of wanted) {
  if (state.done[name]) continue;
  if (ran && (Date.now() - started) / 1000 + COST[name] > LIMIT) break;
  const result = await stages[name]();
  ran++;
  if (result.partial) {
    for (const line of result.lines) console.log(line);
    break;
  }
  if (name === 'compare' && result.failures.length && !state.retried[name]) {
    state.retried[name] = true;
    fs.writeFileSync(stateFile, JSON.stringify(state));
    for (const line of result.lines) console.log(line);
    console.log('REVIEW ' + name + ' failed once; the next run repeats it to rule out timing noise.');
    break;
  }
  state.done[name] = result;
  fs.writeFileSync(stateFile, JSON.stringify(state));
}
const left = wanted.filter(n => !state.done[n]);
if (left.length) {
  console.log('REVIEW continues: finished ' + wanted.filter(n => state.done[n]).join(' ') + ', left ' + left.join(' ') + '. Run the same command again.');
  process.exit(3);
}
fs.rmSync(stateFile, { force: true });

const failures = [];
for (const name of wanted) {
  for (const line of state.done[name].lines) console.log(line);
  failures.push(...state.done[name].failures);
}
for (const f of dead) {
  const owner = truth.unreached[f];
  if (!owner) failures.push('DEAD new unreached module ' + f);
  else if (owed(owner)) failures.push('DEAD ' + owner + ' ' + f + ' is not reached by the app');
}
const perPhase = truth.corpus.phases.map(p => corpus.filter(c => c.phase === p).length);
if (owed(truth.corpus.task) && (corpus.length < truth.corpus.total || perPhase.some(n => n < truth.corpus.perPhase))) {
  failures.push('CORPUS ' + corpus.length + '/' + truth.corpus.total + ' cases, phases 2-8 hold ' + perPhase.join(',') + ', each needs ' + truth.corpus.perPhase);
}
const fz = spawnSync('node', [path.join(here, 'fuzz.mjs'), root], { encoding: 'utf8' });
const fzLine = (fz.stdout || '').trim().split('\n').pop();
const fzWrong = Number((/wrong-high=(\d+)/.exec(fzLine) || [])[1] ?? NaN);
if (!(fzWrong === 0)) {
  const text = 'FUZZ ' + (Number.isNaN(fzWrong) ? 'did not finish: ' + tail(fz, 3) : fzLine + ' (node fuzz.mjs lists them)');
  if (owed('L1b')) failures.push('L1b ' + text); else console.log('open L1b ' + text);
}
const results = state.done.truth.cases;
for (const r of results) {
  if (!r.why) continue;
  if (owed(r.task)) failures.push('TRUTH ' + r.id + ' ' + r.task + ' ' + r.why);
  else console.log('open ' + r.id + ' ' + r.task + ' ' + r.why);
}
for (const f of failures) console.log('FAIL ' + f);
const mine = results.filter(r => r.task === task);
const dirty = git('status', '--porcelain').split('\n').filter(l => l && !l.endsWith('tests/ratchet.json')).length > 0;
console.log('REVIEW task=' + (task ?? 'none') + ' head=' + git('rev-parse', '--short', 'HEAD') + ' tree=' + (dirty ? 'dirty' : 'clean') +
  ' gate=' + (state.done.gate?.status ?? 'skip') + ' compare=' + (state.done.compare?.status ?? 'skip') + ' browser=' + (state.done.browser?.status ?? 'skip') +
  ' task-truth=' + mine.filter(r => !r.why).length + '/' + mine.length +
  ' all-truth=' + results.filter(r => !r.why).length + '/' + results.length +
  ' dead=' + dead.length + ' corpus=' + corpus.length + ' RESULT=' + (failures.length ? 'FAIL' : quick ? 'PARTIAL' : 'PASS'));
process.exit(failures.length ? 1 : 0);
