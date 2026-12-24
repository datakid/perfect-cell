import { cleanPoint, limitsHold } from './clean.js';
import { takeRoots } from './roots-sheet.js';
import { note } from '../notes.js';

const SHOWN = 40;
const KEPT = 5;
const SAME = 1e-9;
const CLOSE = 1e-6;

const apart = (a, b, tol) => a.some((v, i) => Math.abs(v - b[i]) > tol * (1 + Math.abs(v)));
const distance = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

export function listRoots(M, out) {
  const proof = takeRoots(M);
  const x = Array.from(out.x);
  const roots = proof?.roots ?? [];
  const complete = Boolean(proof?.complete);
  const shown = roots.reduce((best, r, i) => (best < 0 || distance(r, x) < distance(roots[best], x) ? i : best), -1);
  const kept = [];
  const add = (r, tol) => {
    if (limitsHold(M, r) && apart(r, x, tol) && kept.every(o => apart(o, r, tol))) kept.push(r);
  };
  roots.forEach((r, i) => {
    if (i === shown && !apart(x, r, CLOSE)) return;
    const tidy = cleanPoint(M, r);
    add(apart(tidy, x, SAME) && kept.every(o => apart(o, tidy, SAME)) ? tidy : r, SAME);
  });
  const found = out.alts.length;
  if (complete) kept.sort((a, b) => a[0] - b[0]);
  else for (const a of out.alts) add(cleanPoint(M, a.x), CLOSE);
  out.alts = kept.slice(0, SHOWN).map(r => ({ x: r }));
  if (kept.length > SHOWN || (!complete && found >= KEPT)) out.notes.push(note('N_ANSWERS_CUT', 'Only some of the other answers are listed.'));
}
