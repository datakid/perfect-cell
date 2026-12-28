export const tests = [];
export const test = (name, run) => tests.push({ name, run });
const text = v => JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? x + 'n' : typeof x === 'number' && !Number.isFinite(x) ? String(x) : x instanceof Map ? [...x] : x instanceof Set ? [...x] : x));
export const eq = (a, b, m = '') => { if (!Object.is(a, b) && text(a) !== text(b)) throw new Error(m + ' got ' + text(a) + ' want ' + text(b)); };
export const ok = (v, m = 'not ok') => { if (!v) throw new Error(m); };
export const near = (a, b, t = 1e-9, m = '') => { if (!(Math.abs(a - b) <= t)) throw new Error(m + ' got ' + a + ' want ' + b); };
export const throws = (f, want) => { try { f(); } catch (e) { if (want instanceof RegExp && !want.test(e.message)) throw new Error('threw ' + e.message); return e; } throw new Error('did not throw'); };
