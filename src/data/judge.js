const RANK = { exact: 4, enclosed: 3, verified: 2, unproven: 1 };
const EXACT_FAMILIES = new Set(['lp', 'lpd', 'milp', 'qp', 'inf', 'sens']);
const lower = s => String(s).toLowerCase();

function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  if (typeof v === 'number' && !Number.isFinite(v)) return JSON.stringify(String(v));
  return JSON.stringify(v === undefined ? null : v);
}

const closeEnough = (a, b, tol) => typeof a === 'number' && Object.is(a, b) || (typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)));

export function engineAdapter(engine) {
  return {
    name: 'engine',
    run(sheet) {
      const M = engine.build(sheet);
      const diagnostics = M.diagnostics || [];
      if (M.err >= 0) return { status: 'error', trust: null, values: {}, f: null, diagnostics, ranges: null, unique: null, altCount: 0, facts: {}, notes: [] };
      const R = engine.solve(M);
      const values = {};
      M.names.forEach((n, i) => { values[lower(n)] = R.E[i]; });
      const ranges = R.ranges ? Object.fromEntries(R.ranges.map((r, j) => [lower(M.names[M.unk[j]]), r])) : null;
      const valuesQ = {};
      if (R.xq) M.unk.forEach((s, j) => { if (R.xq[j] !== null) valuesQ[lower(M.names[s])] = R.xq[j]; });
      const facts = { conflict: R.conflict ? R.conflict.lines.map(l => l + 1) : undefined, attained: R.attained, coverage: R.roots ? R.roots.coverage : undefined, roots: R.roots ? R.roots.list.length : undefined, gapMax: R.gap ? R.gap.upper - R.gap.lower : undefined };
      return { status: R.status, trust: R.trust, values, valuesQ, f: R.f, diagnostics: [...diagnostics, ...(R.diagnostics || [])], ranges, unique: R.unique, altCount: R.alts.length, facts, notes: R.notes || [], sensitivity: R.sensitivity, conflictFix: R.conflict ? R.conflict.fix : null };
    }
  };
}

export function evaluateCase(c, r, hpValue) {
  const reasons = [];
  let wrongProven = false;
  const tol = c.tol !== undefined ? c.tol : EXACT_FAMILIES.has(c.family) ? 1e-9 : 1e-6;
  const statuses = Array.isArray(c.expect) ? c.expect : [c.expect];
  if (!statuses.includes(r.status)) reasons.push('status ' + r.status + ', want ' + statuses.join('|'));
  const rank = r.trust ? RANK[r.trust] || 0 : 0;
  let trustOnly = false;
  if (c.trust && rank < RANK[c.trust]) { reasons.push('trust ' + r.trust + ' is below ' + c.trust); trustOnly = true; }
  if (c.mustNot && r.trust && c.mustNot.includes(r.trust)) { reasons.push('trust ' + r.trust + ' is forbidden'); trustOnly = true; }
  const checkValues = c.valuesWhen ? r.status === c.valuesWhen : statuses.includes(r.status);
  let valueWrong = false;
  const compare = (what, actual, want, t) => {
    if (actual === undefined || actual === null || !closeEnough(actual, want, t)) {
      reasons.push(what + ' is ' + actual + ', want ' + want);
      valueWrong = true;
    }
  };
  if (checkValues) {
    for (const [n, want] of Object.entries(c.values || {})) compare(n, r.values[lower(n)], want, tol);
    for (const [n, expr] of Object.entries(c.valuesExpr || {})) compare(n, r.values[lower(n)], hpValue(expr), tol);
    if (c.f !== undefined && c.f !== null) compare('f', r.f, c.f, tol);
    if (c.fExpr) compare('f', r.f, hpValue(c.fExpr), tol);
    for (const [n, want] of Object.entries(c.valuesQ || {})) {
      if (!r.valuesQ || r.valuesQ[lower(n)] !== want) { reasons.push(n + ' exact form is ' + (r.valuesQ && r.valuesQ[lower(n)]) + ', want ' + want); valueWrong = true; }
    }
    const ex = c.extra || {};
    if (ex.ranges) for (const [n, want] of Object.entries(ex.ranges)) {
      const got = r.ranges && r.ranges[lower(n)];
      if (!got || !closeEnough(got[0], want[0], tol) || !closeEnough(got[1], want[1], tol)) { reasons.push('range of ' + n + ' is ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); valueWrong = true; }
    }
    if (ex.unique !== undefined && r.unique !== ex.unique) { reasons.push('unique is ' + r.unique + ', want ' + ex.unique); valueWrong = true; }
    if (ex.altsMin !== undefined && !(r.altCount >= ex.altsMin)) { reasons.push('alternatives ' + r.altCount + ' is below ' + ex.altsMin); valueWrong = true; }
    if (ex.valueSet) for (const [n, set] of Object.entries(ex.valueSet)) {
      const got = r.values[lower(n)];
      if (!set.some(w => closeEnough(got, w, tol))) { reasons.push(n + ' is ' + got + ', want one of ' + set.join(',')); valueWrong = true; }
    }
    for (const k of ['conflict', 'attained', 'roots', 'coverage', 'gapMax', 'price', 'fixLine', 'fixInsert']) {
      if (ex[k] === undefined) continue;
      const got = r.facts && r.facts[k];
      const ok = k === 'gapMax' ? typeof got === 'number' && got <= ex[k] : canonical(got) === canonical(ex[k]);
      if (!ok) reasons.push('fact ' + k + ' is ' + JSON.stringify(got === undefined ? null : got) + ', want ' + JSON.stringify(ex[k]));
    }
  }
  for (const d of c.diagnostics || []) {
    if (!r.diagnostics.some(x => x.code === d.code && x.line + 1 === d.line)) reasons.push('missing diagnostic ' + d.code + ' on line ' + d.line);
  }
  if (c.noDiagnostics && r.diagnostics.some(x => x.severity === 'error' || x.severity === 'warning')) reasons.push('unexpected error or warning diagnostics');
  if (valueWrong && rank >= RANK.enclosed) wrongProven = true;
  return { pass: reasons.length === 0, reasons, wrongProven, trustOnly: reasons.length > 0 && trustOnly && !valueWrong && statuses.includes(r.status) };
}
