import { createLU as make } from 'https://fastly.jsdelivr.net/gh/datakid/perfect-cell@dd182f87a25a3e9b8a658ad0c5a6f9f36f8ac00b/src/engine/solvers/lp/lu.js';
export const spent = {};
export function createLU(...args) {
  const lu = make(...args);
  const timed = name => (...a) => {
    const t = performance.now(), v = lu[name](...a), s = (spent[name] ||= { ms: 0, calls: 0 });
    s.ms += performance.now() - t;
    s.calls++;
    return v;
  };
  return { factor: timed('factor'), solve: timed('solve'), solveLeft: timed('solveLeft'), replace: timed('replace'), get etas() { return lu.etas; }, get heavy() { return lu.heavy; } };
}
