const BLANK = new Set(['empty', 'calc', 'false', 'ask', 'free']);
const EXACT_KINDS = new Set(['lp-optimal', 'lp-feasible', 'lp-infeasible', 'lp-unbounded', 'milp', 'qp-kkt']);
const ENCLOSED_KINDS = new Set(['enclosure', 'gap']);
const RANK = { unproven: 1, verified: 2, enclosed: 3, exact: 4 };

function accepts() {
  return false;
}

const cap = (trust, limit) => (RANK[trust] > RANK[limit] ? limit : trust);

export function certify(M, R, certificate, ctx) {
  if (BLANK.has(R.status)) {
    R.trust = null;
    return null;
  }
  const tol = M.tol.audit, sound = R.resid <= tol, linear = ctx.sheetClass === 'constant' || ctx.sheetClass === 'affine';
  let trust = 'unproven';
  if (certificate && accepts(certificate, M, R) && EXACT_KINDS.has(certificate.kind)) trust = 'exact';
  else if (certificate && accepts(certificate, M, R) && ENCLOSED_KINDS.has(certificate.kind)) trust = 'enclosed';
  else if (R.status === 'solved' && sound) trust = 'verified';
  else if (R.status === 'optimal' && sound && (ctx.completeSearch || ctx.convex)) trust = 'verified';
  else if (R.status === 'infeasible' && ctx.completeSearch && linear && ctx.crossChecked) trust = 'verified';
  else if (R.status === 'unbounded' && ctx.completeSearch && linear) trust = 'verified';
  if (ctx.budgetHit && (R.status === 'infeasible' || R.status === 'optimal')) trust = cap(trust, 'unproven');
  if (ctx.inexactInput) trust = cap(trust, 'verified');
  if (ctx.userTolOverride) trust = cap(trust, 'verified');
  if (!sound && (R.status === 'solved' || R.status === 'optimal')) trust = cap(trust, 'unproven');
  R.trust = trust;
  return trust;
}
