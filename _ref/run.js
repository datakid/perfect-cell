const SHA = 'dd182f87a25a3e9b8a658ad0c5a6f9f36f8ac00b';
const NEW = 'https://cdn.jsdelivr.net/gh/datakid/perfect-cell@' + SHA + '/';
const OLD = 'https://fastly.jsdelivr.net/gh/datakid/perfect-cell@' + SHA + '/';
const CHANGED = ['src/engine/model/build.js', 'src/engine/model/currency.js', 'src/engine/model/unit-check.js', 'src/engine/diagnostics.js', 'src/engine/parse/phrases.js', 'src/engine/parse/lexer.js', 'src/engine/solvers/lp/tableau.js', 'src/engine/solvers/lp/warm.js', 'src/engine/solvers/best-bound.js'];
const root = new URL('../', location.href).href;
const imports = { [root + 'src/']: NEW + 'src/' };
for (const f of CHANGED) { imports[root + f] = root + f; imports[NEW + f] = root + f; }
for (const h of [NEW, OLD]) imports[h + 'tests/lib/t.mjs'] = root + '_ref/shim.js';
if (document.body.dataset.mode === 'prof') imports[NEW + 'src/engine/solvers/lp/lu.js'] = root + '_ref/lu-timed.js';
imports[root + 'tests/lib/t.mjs'] = root + '_ref/shim.js';
imports[root + 'tests/gen/'] = NEW + 'tests/gen/';
const LOCAL = ['tests/unit/currency.test.mjs', 'tests/unit/warm-branch.test.mjs', 'tests/unit/diagnostic-fixes.test.mjs', 'tests/unit/fixes.test.mjs'];
const tag = document.createElement('script');
tag.type = 'importmap';
tag.textContent = JSON.stringify({ imports });
document.head.append(tag);
const log = (...a) => console.log(a.join(' '));
const rest = () => new Promise(r => setTimeout(r, 0));
const load = p => Promise.all([import(NEW + p), import(OLD + p)]);
const mode = document.body.dataset.mode;
const close = (a, b) => a === b || Math.abs(a - b) <= 1e-7 * (1 + Math.abs(b));

const MODES = {
  async prof() {
    const [N] = await load('src/engine/index.js');
    const K = await import(NEW + 'src/engine/solvers/lp/kernel.js'), B = await import(NEW + 'src/engine/solvers/lp/boxed.js');
    const G = await import(NEW + 'tests/gen/lp.mjs'), S = await import(NEW + 'tests/bench/sheets.mjs'), T = await import(root + '_ref/lu-timed.js');
    for (const [name, k] of [['cover', 4], ['randomSparse', 6]]) {
      const form = B.sparseForm(N.build(S.sheetOf(G.FAMILIES[name](1, 500, 2000, k))));
      K.solveKernel(form);
      for (const q of Object.keys(T.spent)) delete T.spent[q];
      const t = performance.now(), r = K.solveKernel(form), all = performance.now() - t;
      const lu = Object.values(T.spent).reduce((s, q) => s + q.ms, 0);
      log('PROF', name, 'kernel', Math.round(all), 'ms, iterations', r.iterations, Object.entries(T.spent).map(([q, v]) => q + ' ' + Math.round(v.ms) + ' ms/' + v.calls).join(', '), 'pricing and row updates', Math.round(all - lu), 'ms');
    }
  },
  async money() {
    const [N] = await load('src/engine/index.js');
    const V = await import(NEW + 'src/engine/view.js');
    for (const s of ['cost = $5\ntotal = cost * 3', '$5 + €4', 'a = $5 + €4', 'a = $5 + 3', 'a = 5$ + $2', 'x = $5\ny = x + 3', 'p = 12 $/h\nt = 3 h\nc = p * t', 'r = $5/kg', 'price = $10\ncost = $4\nunits = 100\nprofit = (price - cost) * units\nmaximize units\nunits <= 9', 'x + $2 = $7', 'a = -$5', 'a = $5 to €', 'a = $5 to $', 'x <= $5\nmaximize x', 'a = $x', 'r = $5k']) {
      try {
        const M = N.build(s);
        const R = M.err >= 0 ? null : N.solve(M);
        log('MONEY', JSON.stringify(s), R ? R.status + ' ' + JSON.stringify(V.lineViews(M, R).map(v => (v.unit ? v.shown + ' ' + v.unit : v.value ?? v.k))) : 'ERR', M.diagnostics.map(d => d.code + '@' + (d.line + 1)).join());
      } catch (e) { log('MONEY CRASH', s, e.stack); }
    }
  },
  async solver() {
    const [K, KO] = await load('src/engine/solvers/lp/kernel.js');
    const B = await import(NEW + 'src/engine/solvers/lp/boxed.js');
    const G = await import(NEW + 'tests/gen/lp.mjs');
    const [BB] = await load('src/engine/solvers/best-bound.js');
    const [, TO] = await load('src/engine/solvers/lp/tableau.js');
    const W = await import(root + 'src/engine/solvers/lp/warm.js');
    const F = { randomSparse: [40, 90, 5], cover: [40, 90, 4], transport: [5, 7], planning: [8, 3], blend: [20, 25], degenerate: [25, 40] };
    const formOf = p => {
      const rows = p.rows.map(r => ({ a: r.a, op: r.op[0], b: r.b }));
      p.lo.forEach((v, j) => { if (isFinite(v)) rows.push({ a: p.c.map((_, k) => +(k === j)), op: '>', b: v }); });
      p.hi.forEach((v, j) => { if (isFinite(v)) rows.push({ a: p.c.map((_, k) => +(k === j)), op: '<', b: v }); });
      return rows;
    };
    for (const [name, args] of Object.entries(F)) {
      let ok = 0, limit = 0, oldLimit = 0, bits = 0;
      const bad = [];
      for (let seed = 1; seed <= 100; seed++) {
        const p = G.FAMILIES[name](seed, ...args);
        const form = { n: p.n, c: Float64Array.from(p.c), rows: formOf(p).map(r => { const idx = r.a.map((v, j) => (v ? j : -1)).filter(j => j >= 0); return { idx, val: idx.map(j => r.a[j]), op: r.op, b: r.b }; }) };
        const a = K.solveKernel(form), a2 = K.solveKernel(form), b = B.solveBoxed(form), o = KO.solveKernel(form);
        if (JSON.stringify(a) !== JSON.stringify(a2)) bits++;
        if (o.status === 'limit') oldLimit++;
        if (a.status === 'limit') limit++;
        else if (a.status === b.status && (a.f === b.f || Math.abs(a.f - b.f) <= 1e-9 * (1 + Math.abs(b.f)))) ok++;
        else bad.push(seed + ':' + a.status + '/' + b.status + ' ' + a.f + '/' + b.f);
      }
      log('KERNEL', name, 'ok', ok, 'limit', limit, 'oldLimit', oldLimit, 'bitdiff', bits, 'bad', bad.length, bad.slice(0, 3).join(' ; '));
      await rest();
    }
    const r = G.rng(77), int = (a, b) => a + Math.floor(r() * (b - a + 1));
    let ok = 0, workNew = 0, workCold = 0, feasible = 0;
    const bad = [];
    for (let t = 0; t < 300; t++) {
      const n = int(2, 4), m = int(1, 4), top = 5, A = [], ops = [], b = [];
      for (let i = 0; i < m; i++) { A.push(Array.from({ length: n }, () => int(-6, 9))); ops.push(['<', '>', '<', '='][int(0, i === 3 ? 3 : 2)]); b.push(int(0, 25)); }
      for (let j = 0; j < n; j++) for (const [op, v] of [['>', 0], ['<', top]]) { A.push(Array.from({ length: n }, (_, k) => +(k === j))); ops.push(op); b.push(v); }
      const L = { A, ops, b, c: Array.from({ length: n }, () => int(-9, 9)) };
      let best = Infinity;
      const x = Array(n).fill(0);
      const go = j => {
        if (j === n) { if (A.every((a, i) => { const s = a.reduce((q, v, k) => q + v * x[k], 0); return ops[i] === '=' ? s === b[i] : ops[i] === '<' ? s <= b[i] : s >= b[i]; })) best = Math.min(best, L.c.reduce((q, v, k) => q + v * x[k], 0)); return; }
        for (let v = 0; v <= top; v++) { x[j] = v; go(j + 1); }
      };
      go(0);
      const R = { work: 0, nodes: 0, limit: Infinity, stopped: null };
      const q = BB.bestBound(L, L.c.map((_, j) => j), R, { feas: 1e-7, whole: 1e-6 });
      workNew += R.work;
      if (best < Infinity) feasible++;
      const good = q && !q.cut && (best === Infinity ? q.status === 'infeasible' : q.status === 'optimal' && close(q.f, best));
      if (good) ok++; else bad.push(t + ':' + JSON.stringify(q && [q.status, q.f, q.cut]) + ' want ' + best);
    }
    log('WHOLE brute ok', ok, '/ 300 feasible', feasible, 'bad', bad.length, bad.slice(0, 4).join(' ; '));
    const [, BO] = await load('src/engine/solvers/best-bound.js');
    for (let s = 1; s <= 4; s++) {
      const p = G.blend(s, 14, 12), rows = formOf(p);
      const L = { A: rows.map(q => q.a), ops: rows.map(q => q.op), b: rows.map(q => q.b), c: p.c };
      const go = E => { const R = { work: 0, nodes: 0, limit: Infinity, stopped: null }, t = performance.now(), q = E.bestBound(L, p.c.map((_, j) => j), R, { feas: 1e-7, whole: 1e-6 }); return [q && q.status, q && +q.f.toFixed(6), q && q.cut, 'nodes', R.nodes, 'work', (R.work / 1e6).toFixed(1) + 'M', Math.round(performance.now() - t) + 'ms'].join(' '); };
      log('WHOLE blend', s, 'new', go(BB), '| old', go(BO));
      await rest();
    }
  },
  async perf() {
    const [N, O] = await load('src/engine/index.js');
    const [K, KO] = await load('src/engine/solvers/lp/kernel.js');
    const B = await import(NEW + 'src/engine/solvers/lp/boxed.js');
    const G = await import(NEW + 'tests/gen/lp.mjs'), S = await import(NEW + 'tests/bench/sheets.mjs');
    const mid = l => Math.round(l.slice(1).sort((a, b) => a - b)[(l.length - 1) >> 1]);
    for (const [name, k] of [['cover', 4], ['randomSparse', 6]]) {
      const text = S.sheetOf(G.FAMILIES[name](1, 500, 2000, k)), T = {};
      const time = (key, f) => { const t = performance.now(), v = f(); (T[key] ||= []).push(performance.now() - t); return v; };
      let a, b, it;
      for (let i = 0; i < 6; i++) {
        const Mo = time('buildOld', () => O.build(text)), Mn = time('buildNew', () => N.build(text)), form = B.sparseForm(Mn);
        time('kernelOld', () => KO.solveKernel(form)); it = time('kernelNew', () => K.solveKernel(form)).iterations;
        b = time('wholeOld', () => O.solve(O.build(text))); a = time('wholeNew', () => N.solve(N.build(text)));
        await rest();
      }
      log('PERF', name, Object.entries(T).map(([q, l]) => q + ' ' + mid(l)).join('  '), 'coldNew', Math.round(T.wholeNew[0]), 'it', it, a.status, a.trust, b.trust, 'f', a.f, b.f);
    }
    log('PERF', navigator.userAgent, navigator.hardwareConcurrency);
  },
  async corpus() {
    const [N, O] = await load('src/engine/index.js');
    const files = (await (await fetch('files.json')).json()).files.map(f => f.name).filter(n => /^\/tests\/corpus\/.*\.json$/.test(n) && !/known/.test(n));
    let count = 0, same = 0;
    for (const f of files) {
      const list = await (await fetch(NEW + f.slice(1))).json();
      for (const c of Array.isArray(list) ? list : list.cases || []) {
        if (!c.sheet) continue;
        count++;
        const view = E => { try { const M = E.build(c.sheet), R = M.err >= 0 ? null : E.solve(M); return JSON.stringify([M.diagnostics.map(d => d.code + d.line), R && [R.status, R.trust, R.f, R.x, R.notes.map(n => n.code)]]); } catch (e) { return 'CRASH ' + e.message; } };
        const a = view(N), b = view(O);
        if (a === b) same++; else log('CORPUS', c.id, 'NEW', a.slice(0, 300), 'OLD', b.slice(0, 300));
        await rest();
      }
      log('CORPUS after', f, same, '/', count);
    }
    log('CORPUS DONE', same, '/', count);
  },
  async unit() {
    const shim = await import(root + '_ref/shim.js');
    const files = (await (await fetch('files.json')).json()).files.map(f => f.name.slice(1)).filter(n => /^tests\/(unit|props)\/.*\.mjs$/.test(n));
    for (const f of LOCAL) if (!files.includes(f)) files.push(f);
    const src = await Promise.all(files.map(async f => [f, await (await fetch((LOCAL.includes(f) ? root : NEW) + f)).text()]));
    const run = async (h, f) => { shim.tests.length = 0; await import(h + f); const out = new Map(); for (const t of shim.tests.slice()) { try { await t.run(); out.set(t.name, null); } catch (e) { out.set(t.name, e.message); } } return out; };
    const first = f => (/money|unit|statement|lexer|diag|best|milp|kernel|bound|warm|tableau|simplex|build|parser/.test(f) ? 0 : 1);
    src.sort((a, b) => first(a[0]) - first(b[0]));
    let pass = 0, node = 0;
    const stop = performance.now() + 100000;
    for (const [f, text] of src) {
      if (/from 'node:|check\.mjs|lint\.mjs|build\.mjs'/.test(text)) { node++; continue; }
      if (performance.now() > stop) { log('UNIT out of time at', f); break; }
      try {
        const got = await run(LOCAL.includes(f) ? root : NEW, f), bad = [...got].filter(q => q[1] !== null);
        pass += got.size - bad.length;
        if (bad.length) { const was = LOCAL.includes(f) ? new Map(bad.map(q => [q[0], null])) : await run(OLD, f); for (const [n, e] of bad) log('UNIT', was.get(n) === null ? 'REGRESSION' : 'also-old', f, '|', n, '|', e.slice(0, 400)); }
      } catch (e) { log('UNIT load', f, e.message.slice(0, 160)); }
      await rest();
    }
    log('UNIT DONE pass', pass, 'needs-node files', node, 'of', files.length);
  }
};
MODES[mode]().then(() => { log('END', mode); document.body.insertAdjacentHTML('beforeend', '<p id="end">end</p>'); }, e => { log('FAILED', e.stack || e); document.body.insertAdjacentHTML('beforeend', '<p id="end">failed</p>'); });
