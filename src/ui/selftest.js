import { build } from '../engine/model/build.js';
import { solve } from '../engine/solve.js';
import { esc } from './dom.js';

const EACH = 25;
const join = (...lines) => lines.join('\n');
const signed = v => (v < 0 ? '- ' + -v : '+ ' + v);

const FAMILIES = {
  arithmetic: (a, b) => ({ sheet: join('a = ' + a, 'b = ' + b, 'c = a * b + a'), status: 'calc', values: { c: a * b + a } }),
  percent: (a, b) => ({ sheet: join('base = ' + a * 100, 'part = ' + b + '% of base'), status: 'calc', values: { part: a * b } }),
  equations: (a, b) => ({ sheet: join('x + y = ' + (a + b), 'x - y = ' + (a - b)), status: 'solved', values: { x: a, y: b } }),
  root: a => ({ sheet: join('x ^ 2 = ' + a * a, 'x >= 0'), status: 'solved', values: { x: a } }),
  corner: (a, b) => ({ sheet: join('x >= 0', 'y >= 0', 'x <= ' + a, 'y <= ' + b, 'maximize 3 * x + 5 * y'), status: 'optimal', f: 3 * a + 5 * b, values: { x: a, y: b } }),
  whole: (a, b) => ({ sheet: join('x is whole', 'x >= 0', (b + 1) + ' * x <= ' + (a * (b + 1) + b), 'maximize x'), status: 'optimal', f: a, values: { x: a } }),
  bowl: (a, b) => ({ sheet: join('minimize (x ' + signed(-a) + ') ^ 2 + (y ' + signed(b) + ') ^ 2 + ' + a), status: 'optimal', f: a, values: { x: a, y: -b } }),
  list: (a, b) => ({ sheet: join('x in {' + a + ', ' + (a + b) + ', ' + (a + 2 * b) + '}', 'maximize x'), status: 'optimal', f: a + 2 * b, values: { x: a + 2 * b } }),
  product: (a, b) => ({ sheet: join('x + y = ' + 2 * (a + b), 'x >= 0', 'y >= 0', 'maximize y * x'), status: 'optimal', f: (a + b) ** 2, values: { x: a + b, y: a + b } }),
  speed: (a, b) => ({ sheet: join('d = ' + a * b + ' km', 't = ' + b + ' h', 'v = d / t'), status: 'calc', values: { d: a * b * 1000, t: b * 3600, v: a / 3.6 } }),
  conflict: (a, b) => ({ sheet: join('x >= ' + (a + b), 'x <= ' + a), status: 'infeasible' }),
  open: a => ({ sheet: join('x >= ' + a, 'maximize x'), status: 'unbounded' })
};

export const cases = () => Object.entries(FAMILIES).flatMap(([name, make]) => Array.from({ length: EACH }, (_, i) => ({ id: name + ' ' + (i + 1), ...make(2 + i, 2 + ((i * 7) % 11)) })));

const close = (got, want) => Math.abs(got - want) <= 1e-6 * Math.max(1, Math.abs(want));

export function judge(c) {
  const M = build(c.sheet);
  if (M.err >= 0) return 'not read';
  const R = solve(M);
  if (R.status !== c.status) return 'status ' + R.status;
  const slot = new Map(M.names.map((n, i) => [n, i]));
  for (const [name, want] of Object.entries(c.values || {})) if (!close(R.E[slot.get(name)], want)) return name + ' is ' + R.E[slot.get(name)];
  if (c.f !== undefined && !close(R.f, c.f)) return 'goal is ' + R.f;
  return '';
}

export function runSelftest() {
  const box = document.createElement('dialog');
  box.className = 'ask selftest';
  box.setAttribute('aria-labelledby', 'selftestTitle');
  box.innerHTML = '<h3 id="selftestTitle">' + esc('Self-test') + '</h3><p role="status"></p><ul></ul><div><button type="button" class="btn">Close</button></div>';
  document.body.append(box);
  const all = cases();
  const line = box.querySelector('p');
  const list = box.querySelector('ul');
  let closed = false;
  box.querySelector('button').addEventListener('click', () => box.close());
  box.addEventListener('close', () => {
    closed = true;
    box.remove();
  });
  box.showModal();
  let next = 0, failed = 0;
  const slice = () => {
    if (closed) return;
    const until = performance.now() + 40;
    while (next < all.length && performance.now() < until) {
      const c = all[next++];
      let reason;
      try {
        reason = judge(c);
      } catch (e) {
        reason = e.message;
      }
      if (reason) {
        failed++;
        list.insertAdjacentHTML('beforeend', '<li>' + esc(c.id + ': ' + reason) + '</li>');
      }
    }
    line.textContent = next < all.length ? 'Running ' + next + ' of ' + all.length : all.length - failed + ' of ' + all.length + ' passed';
    box.dataset.done = next < all.length ? '' : 'yes';
    if (next < all.length) setTimeout(slice, 0);
  };
  setTimeout(slice, 0);
}
