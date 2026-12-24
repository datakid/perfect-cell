import { $ } from './dom.js';

export function initSpec(SPEC) {
  const built = SPEC.filter(s => s[0]).length;
  $('specBody').innerHTML = specHtml(SPEC, built);
  $('spec').setAttribute('aria-label', 'Spec');
  $('specBtn').addEventListener('click', () => $('spec').showModal());
  $('spec').addEventListener('click', e => e.target === $('spec') && $('spec').close());
}

function specHtml(SPEC, built) {
  return '<header class="sh"><div><h3>Engine spec</h3><p class="sub">' + built + ' built · ' + (SPEC.length - built) + ' next</p></div><form method="dialog"><button class="btn">Close</button></form><i style="--p:' + 100 * built / SPEC.length + '%"></i></header><ol>' + SPEC.map(s => '<li><em class="badge ' + (s[0] ? 'g' : 'w') + '">' + (s[0] ? 'built' : 'next') + '</em><div><b>' + s[1] + '</b>' + s[2] + '</div></li>').join('') + '</ol>';
}
