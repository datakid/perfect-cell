import { esc } from './dom.js';

const LONGEST = 24;

function repeats(text) {
  if (!text || text.length > LONGEST || !text.includes('/')) return false;
  let bottom = BigInt(text.split('/')[1]);
  for (const factor of [2n, 5n]) while (bottom % factor === 0n) bottom /= factor;
  return bottom > 1n;
}

function calculated(M) {
  const last = M.out.map(r => r.k === 'def').lastIndexOf(true);
  if (last < 0) return [];
  const slot = M.out[last].slot;
  const def = M.defs.find(d => d.slot === slot);
  const value = def && M.affineExact(def.ast);
  if (!value || value.coef.size) return [];
  const { n, d } = value.c0;
  return [[M.names[slot], d === 1n ? String(n) : n + '/' + d]];
}

export function exactHtml(M, result) {
  if (M.units) return '';
  const pairs = result.status === 'calc' ? calculated(M) : (result.xq || []).slice(0, 14).map((q, i) => [M.names[M.unk[i]], q]);
  const shown = pairs.filter(([, q]) => repeats(q));
  return shown.length ? '<p class="exact">Exact: ' + shown.map(([name, q]) => esc(name + ' = ' + q)).join(', ') + '</p>' : '';
}
